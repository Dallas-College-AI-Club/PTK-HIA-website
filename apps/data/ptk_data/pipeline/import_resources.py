#!/usr/bin/env python3
"""
Dallas College PTK HIA - Embedded Resource Importer

Validates an embedded resource JSON envelope (`extracted_chunks_embedded.json`)
and reconciles it into PostgreSQL (`resource` and `resource_chunk` tables).

Usage:
    uv run python -m ptk_data.pipeline.import_resources -i <embedded_chunks.json>
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sys
from typing import Any, Sequence
from urllib.parse import urlparse

from sqlalchemy import delete, func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import sessionmaker

from ptk_data.database import DatabaseSetupError, get_engine, get_session_factory
from ptk_data.models import Resource, ResourceChunk

EMBEDDING_DIMENSIONS = 384
# Tolerance matches embed_chunks.validate_vector for L2-normalized 384-dim vectors.
UNIT_NORM_MIN = 0.98
UNIT_NORM_MAX = 1.02


class ImportValidationError(ValueError):
    """Raised when the input JSON envelope or pruning flags fail pre-flight validation."""


@dataclass(frozen=True, slots=True)
class ValidatedChunk:
    chunk_index: int
    chunk_text: str
    embedding: list[float]


@dataclass(frozen=True, slots=True)
class ValidatedDocument:
    doc_id: str
    title: str
    source_url: str
    source_hash: str
    chunks: tuple[ValidatedChunk, ...]


@dataclass(frozen=True, slots=True)
class ValidatedExport:
    is_complete_run: bool
    allow_prune: bool
    documents: tuple[ValidatedDocument, ...]
    warnings: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class ImportSummary:
    inserted: int
    updated: int
    skipped: int
    pruned: int
    chunks_written: int
    warnings: tuple[str, ...]


def _require_non_empty_str(
    record: dict[str, Any], key: str, context: str, *, strip_value: bool = True
) -> str:
    value = record.get(key)
    if not isinstance(value, str) or not value.strip():
        raise ImportValidationError(f"{context} is missing a non-empty '{key}' string.")
    return value.strip() if strip_value else value


def _require_non_negative_int(record: dict[str, Any], key: str, context: str) -> int:
    value = record.get(key)
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ImportValidationError(
            f"{context} must have a non-negative integer '{key}'."
        )
    return value


def _require_optional_bool(data: dict[str, Any], key: str) -> bool:
    if key not in data:
        return False
    value = data[key]
    if not isinstance(value, bool):
        raise ImportValidationError(f"Envelope field '{key}' must be a boolean.")
    return value


def _is_http_url(value: str) -> bool:
    parsed = urlparse(value.strip())
    return parsed.scheme.lower() in {"http", "https"} and bool(parsed.netloc)


def validate_embedding(vector: Any, context: str) -> list[float]:
    """Validate that an embedding is a finite 384-float unit-norm vector."""
    if not isinstance(vector, list):
        raise ImportValidationError(f"{context} embedding must be a JSON array.")
    if len(vector) != EMBEDDING_DIMENSIONS:
        raise ImportValidationError(
            f"{context} embedding has {len(vector)} dimensions; expected {EMBEDDING_DIMENSIONS}."
        )

    floats: list[float] = []
    for idx, item in enumerate(vector):
        if isinstance(item, bool) or not isinstance(item, (int, float)):
            raise ImportValidationError(
                f"{context} embedding contains non-numeric value at index {idx}."
            )
        fval = float(item)
        if not math.isfinite(fval):
            raise ImportValidationError(
                f"{context} embedding contains non-finite value at index {idx}."
            )
        floats.append(fval)

    norm = math.hypot(*floats)
    if not (UNIT_NORM_MIN <= norm <= UNIT_NORM_MAX):
        raise ImportValidationError(
            f"{context} embedding norm {norm:.4f} is outside unit-norm tolerance "
            f"[{UNIT_NORM_MIN:.2f}, {UNIT_NORM_MAX:.2f}]."
        )
    return floats


def _parse_manifest(
    raw_manifest: list[Any],
) -> tuple[list[dict[str, Any]], dict[str, dict[str, Any]]]:
    manifest_entries: list[dict[str, Any]] = []
    by_doc_id: dict[str, dict[str, Any]] = {}

    for idx, entry in enumerate(raw_manifest):
        context = f"Manifest entry at index {idx}"
        if not isinstance(entry, dict):
            raise ImportValidationError(f"{context} must be a JSON object.")

        doc_id = _require_non_empty_str(entry, "doc_id", context)
        if doc_id in by_doc_id:
            raise ImportValidationError(f"Duplicate doc_id '{doc_id}' in manifest.")

        source_url = _require_non_empty_str(entry, "source_url", context)
        source_hash = _require_non_empty_str(entry, "source_hash", context)
        chunk_count = _require_non_negative_int(entry, "chunk_count", context)
        if chunk_count == 0:
            raise ImportValidationError(
                f"{context} (doc_id '{doc_id}') has chunk_count=0; zero-chunk documents "
                "are rejected so they cannot delete or create empty resources."
            )

        normalized = {
            "doc_id": doc_id,
            "source_url": source_url,
            "source_hash": source_hash,
            "chunk_count": chunk_count,
        }
        manifest_entries.append(normalized)
        by_doc_id[doc_id] = normalized

    return manifest_entries, by_doc_id


def _parse_chunks(
    raw_chunks: list[Any], manifest_by_doc_id: dict[str, dict[str, Any]]
) -> tuple[dict[str, list[ValidatedChunk]], dict[str, str]]:
    chunks_by_doc_id: dict[str, list[ValidatedChunk]] = {
        doc_id: [] for doc_id in manifest_by_doc_id
    }
    titles_by_doc_id: dict[str, str] = {}
    seen_indexes_by_doc_id: dict[str, set[int]] = {
        doc_id: set() for doc_id in manifest_by_doc_id
    }

    for idx, chunk in enumerate(raw_chunks):
        context = f"Chunk at index {idx}"
        if not isinstance(chunk, dict):
            raise ImportValidationError(f"{context} must be a JSON object.")

        doc_id = _require_non_empty_str(chunk, "doc_id", context)
        if doc_id not in manifest_by_doc_id:
            raise ImportValidationError(
                f"{context} references doc_id '{doc_id}' which is missing from manifest."
            )

        title = _require_non_empty_str(chunk, "title", context)
        source_url = _require_non_empty_str(chunk, "source_url", context)
        chunk_text = _require_non_empty_str(
            chunk, "chunk_text", context, strip_value=False
        )
        chunk_index = _require_non_negative_int(chunk, "chunk_index", context)

        expected_url = manifest_by_doc_id[doc_id]["source_url"]
        if source_url != expected_url:
            raise ImportValidationError(
                f"{context} source_url does not match manifest source_url for doc_id '{doc_id}'."
            )

        existing_title = titles_by_doc_id.get(doc_id)
        if existing_title is None:
            titles_by_doc_id[doc_id] = title
        elif existing_title != title:
            raise ImportValidationError(
                f"{context} title '{title}' conflicts with earlier title '{existing_title}' "
                f"for doc_id '{doc_id}'."
            )

        seen_indexes = seen_indexes_by_doc_id[doc_id]
        if chunk_index in seen_indexes:
            raise ImportValidationError(
                f"Duplicate chunk_index {chunk_index} for doc_id '{doc_id}'."
            )
        seen_indexes.add(chunk_index)

        embedding = validate_embedding(chunk.get("embedding"), context)
        chunks_by_doc_id[doc_id].append(
            ValidatedChunk(
                chunk_index=chunk_index,
                chunk_text=chunk_text,
                embedding=embedding,
            )
        )

    return chunks_by_doc_id, titles_by_doc_id


def load_and_validate_export(
    input_path: Path, *, prune: bool = False
) -> ValidatedExport:
    """
    Read and validate the complete JSON export before any database work begins.
    """
    try:
        resolved_path = input_path.expanduser().resolve()
    except OSError as exc:
        raise ImportValidationError(
            f"Unable to resolve input JSON path {input_path}: {exc}"
        ) from exc

    if not resolved_path.exists() or not resolved_path.is_file():
        raise ImportValidationError(f"Input JSON file not found: {resolved_path}")

    try:
        raw_text = resolved_path.read_text(encoding="utf-8")
        data = json.loads(raw_text)
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ImportValidationError(
            f"Failed to read valid JSON from {resolved_path}: {exc}"
        ) from exc

    if not isinstance(data, dict):
        raise ImportValidationError(
            "Input JSON must be an envelope object containing 'manifest' and 'chunks'."
        )

    raw_manifest = data.get("manifest")
    raw_chunks = data.get("chunks")
    if not isinstance(raw_manifest, list) or not isinstance(raw_chunks, list):
        raise ImportValidationError(
            "Input JSON envelope must contain list fields 'manifest' and 'chunks'."
        )

    is_complete_run = _require_optional_bool(data, "is_complete_run")
    allow_prune = _require_optional_bool(data, "allow_prune")
    if prune and not (is_complete_run and allow_prune):
        raise ImportValidationError(
            "Pruning requires both 'is_complete_run: true' and 'allow_prune: true' in the manifest."
        )
    if prune and not raw_manifest:
        raise ImportValidationError(
            "Refusing to prune with an empty manifest; clear all resources explicitly if intended."
        )

    if "total_documents" in data:
        total_docs = _require_non_negative_int(data, "total_documents", "Envelope")
        if total_docs != len(raw_manifest):
            raise ImportValidationError(
                f"Envelope total_documents ({total_docs}) does not match manifest length ({len(raw_manifest)})."
            )

    if "total_chunks" in data:
        total_chunks = _require_non_negative_int(data, "total_chunks", "Envelope")
        if total_chunks != len(raw_chunks):
            raise ImportValidationError(
                f"Envelope total_chunks ({total_chunks}) does not match chunks length ({len(raw_chunks)})."
            )

    manifest_entries, manifest_by_doc_id = _parse_manifest(raw_manifest)
    chunks_by_doc_id, titles_by_doc_id = _parse_chunks(raw_chunks, manifest_by_doc_id)

    documents: list[ValidatedDocument] = []
    warnings: list[str] = []

    for entry in manifest_entries:
        doc_id = entry["doc_id"]
        doc_chunks = sorted(chunks_by_doc_id[doc_id], key=lambda c: c.chunk_index)
        expected_count = entry["chunk_count"]
        if len(doc_chunks) != expected_count:
            raise ImportValidationError(
                f"Manifest chunk_count ({expected_count}) does not match actual chunk count "
                f"({len(doc_chunks)}) for doc_id '{doc_id}'."
            )

        if not doc_chunks:
            raise ImportValidationError(
                f"Document '{doc_id}' has no chunks; zero-chunk documents are rejected."
            )

        source_url = entry["source_url"]
        if not _is_http_url(source_url):
            warnings.append(
                f"Warning: doc_id '{doc_id}' has non-HTTP source_url '{source_url}'."
            )

        documents.append(
            ValidatedDocument(
                doc_id=doc_id,
                title=titles_by_doc_id[doc_id],
                source_url=source_url,
                source_hash=entry["source_hash"],
                chunks=tuple(doc_chunks),
            )
        )

    return ValidatedExport(
        is_complete_run=is_complete_run,
        allow_prune=allow_prune,
        documents=tuple(documents),
        warnings=tuple(warnings),
    )


def _upsert_document(
    session_factory: sessionmaker,
    doc: ValidatedDocument,
    *,
    force: bool,
) -> tuple[str, int]:
    """Reconcile one document inside its own isolated transaction."""
    if not doc.chunks:
        raise ImportValidationError(
            f"Document '{doc.doc_id}' has no chunks; refusing to delete or insert an empty resource."
        )

    with session_factory() as session, session.begin():
        existing = session.scalar(select(Resource).where(Resource.doc_id == doc.doc_id))

        if existing is None:
            resource = Resource(
                doc_id=doc.doc_id,
                title=doc.title,
                source_url=doc.source_url,
                content_hash=doc.source_hash,
            )
            session.add(resource)
            session.flush()
            session.add_all(
                [
                    ResourceChunk(
                        resource_id=resource.id,
                        chunk_index=chunk.chunk_index,
                        content=chunk.chunk_text,
                        embedding=chunk.embedding,
                    )
                    for chunk in doc.chunks
                ]
            )
            return "inserted", len(doc.chunks)

        existing_chunk_count = session.scalar(
            select(func.count())
            .select_from(ResourceChunk)
            .where(ResourceChunk.resource_id == existing.id)
        )
        is_unchanged = (
            existing.content_hash == doc.source_hash
            and existing_chunk_count == len(doc.chunks)
            and existing.title == doc.title
            and existing.source_url == doc.source_url
        )
        if is_unchanged and not force:
            return "skipped", 0

        existing.title = doc.title
        existing.source_url = doc.source_url
        existing.content_hash = doc.source_hash
        existing.updated_at = datetime.now(timezone.utc)

        session.execute(
            delete(ResourceChunk).where(ResourceChunk.resource_id == existing.id)
        )
        # Flush deletion before reinserting so (resource_id, chunk_index) stays unique.
        session.flush()
        session.add_all(
            [
                ResourceChunk(
                    resource_id=existing.id,
                    chunk_index=chunk.chunk_index,
                    content=chunk.chunk_text,
                    embedding=chunk.embedding,
                )
                for chunk in doc.chunks
            ]
        )
        return "updated", len(doc.chunks)


def _prune_missing_documents(
    session_factory: sessionmaker, active_doc_ids: list[str]
) -> int:
    """Delete documents absent from an authoritative, non-empty complete manifest."""
    if not active_doc_ids:
        raise ImportValidationError(
            "Refusing to prune with an empty manifest; clear all resources explicitly if intended."
        )

    with session_factory() as session, session.begin():
        query = select(Resource).where(Resource.doc_id.notin_(active_doc_ids))
        stale_resources = session.scalars(query).all()
        for resource in stale_resources:
            session.delete(resource)
        return len(stale_resources)


def reconcile_resources(
    export: ValidatedExport,
    session_factory: sessionmaker,
    *,
    prune: bool = False,
    force: bool = False,
) -> ImportSummary:
    """Import validated documents into the database and optionally prune stale rows."""
    if prune and not (export.is_complete_run and export.allow_prune):
        raise ImportValidationError(
            "Pruning requires both 'is_complete_run: true' and 'allow_prune: true' in the manifest."
        )
    if prune and not export.documents:
        raise ImportValidationError(
            "Refusing to prune with an empty manifest; clear all resources explicitly if intended."
        )

    counts = {"inserted": 0, "updated": 0, "skipped": 0, "pruned": 0}
    chunks_written = 0

    for doc in export.documents:
        action, written = _upsert_document(session_factory, doc, force=force)
        counts[action] += 1
        chunks_written += written

    if prune:
        active_doc_ids = [doc.doc_id for doc in export.documents]
        counts["pruned"] += _prune_missing_documents(session_factory, active_doc_ids)

    return ImportSummary(
        inserted=counts["inserted"],
        updated=counts["updated"],
        skipped=counts["skipped"],
        pruned=counts["pruned"],
        chunks_written=chunks_written,
        warnings=export.warnings,
    )


def format_summary(summary: ImportSummary) -> str:
    lines = list(summary.warnings)
    lines.extend(
        [
            "Import complete:",
            f"  inserted:       {summary.inserted}",
            f"  updated:        {summary.updated}",
            f"  skipped:        {summary.skipped}",
            f"  pruned:         {summary.pruned}",
            f"  chunks_written: {summary.chunks_written}",
        ]
    )
    return "\n".join(lines)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "-i",
        "--input",
        type=Path,
        required=True,
        help="Path to the embedded chunks JSON envelope produced by embed_chunks.py.",
    )
    parser.add_argument(
        "--prune",
        action=argparse.BooleanOptionalAction,
        default=False,
        help="Delete DB resources absent from a complete, prune-enabled manifest (default: --no-prune).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        default=False,
        help="Replace existing resource chunks even when content_hash and metadata match.",
    )
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    try:
        export = load_and_validate_export(args.input, prune=args.prune)
    except ImportValidationError as error:
        print(f"Validation failed: {error}", file=sys.stderr)
        return 1

    engine = None
    try:
        engine = get_engine()
        session_factory = get_session_factory()
        summary = reconcile_resources(
            export,
            session_factory,
            prune=args.prune,
            force=args.force,
        )
        print(format_summary(summary))
        return 0
    except ImportValidationError as error:
        print(f"Validation failed: {error}", file=sys.stderr)
        return 1
    except DatabaseSetupError as error:
        print(error, file=sys.stderr)
        return 1
    except SQLAlchemyError:
        print(
            "Database import failed. Verify database connectivity, initialized tables, "
            "and pgvector HALFVEC(384) schema support.",
            file=sys.stderr,
        )
        return 1
    finally:
        if engine is not None:
            engine.dispose()


if __name__ == "__main__":
    raise SystemExit(main())

