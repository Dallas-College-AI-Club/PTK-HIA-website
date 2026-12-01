"""Connect to PTK PostgreSQL and explicitly initialize the resource schema."""

import argparse
import os
import sys
from functools import cache
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError, SQLAlchemyError
from sqlalchemy.orm import sessionmaker


class DatabaseSetupError(Exception):
    """An error with a message safe to show in the CLI."""


@cache
def get_engine() -> Engine:
    """Create the shared psycopg engine on demand without opening a connection."""
    env_file = Path(__file__).resolve().parents[1] / ".env"
    database_url = os.environ.get("DATABASE_URL")
    if database_url is None:
        database_url = dotenv_values(env_file).get("DATABASE_URL")
    if not database_url or not database_url.strip():
        raise DatabaseSetupError("Set DATABASE_URL for PTK development in apps/data/.env.")

    try:
        url = make_url(database_url.strip())
    except (ArgumentError, ValueError):
        raise DatabaseSetupError("DATABASE_URL must be a valid PostgreSQL URL.") from None
    if url.drivername not in {"postgres", "postgresql", "postgresql+psycopg"}:
        raise DatabaseSetupError("DATABASE_URL must be a valid PostgreSQL URL.")

    return create_engine(
        url.set(drivername="postgresql+psycopg"),
        connect_args={"connect_timeout": 5},
        pool_pre_ping=True,
        hide_parameters=True,
    )


@cache
def get_session_factory() -> sessionmaker:
    """Return the shared session factory. Use each session in a with block."""
    return sessionmaker(bind=get_engine())


def check_database(engine: Engine) -> None:
    with engine.connect() as connection:
        connection.execute(text("SET TRANSACTION READ ONLY"))
        connection.execute(text("SELECT 1")).scalar_one()


def initialize_schema(engine: Engine) -> None:
    from ptk_data.models import Base, Resource, ResourceChunk

    with engine.begin() as connection:
        has_vector = connection.execute(
            text("SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_extension WHERE extname = 'vector')")
        ).scalar_one()
        if not has_vector:
            raise DatabaseSetupError(
                "The vector extension is missing. Ask the Neon development database "
                "maintainer to enable it, then rerun --init."
            )
        has_halfvec = connection.execute(
            text("SELECT pg_catalog.to_regtype('halfvec') IS NOT NULL")
        ).scalar_one()
        if not has_halfvec:
            raise DatabaseSetupError(
                "The halfvec type is unavailable. Ask the Neon development database "
                "maintainer to check the vector extension version and schema search path."
            )

        Base.metadata.create_all(
            bind=connection,
            tables=[Resource.__table__, ResourceChunk.__table__],
            checkfirst=True,
        )

        embedding_matches = connection.execute(
            text(
                """
                SELECT EXISTS (
                    SELECT 1
                    FROM pg_catalog.pg_attribute
                    WHERE attrelid = pg_catalog.to_regclass('resource_chunk')
                      AND attname = 'embedding'
                      AND NOT attisdropped
                      AND attnotnull
                      AND pg_catalog.format_type(atttypid, atttypmod) = 'halfvec(384)'
                )
                """
            )
        ).scalar_one()
        if not embedding_matches:
            raise DatabaseSetupError(
                "resource_chunk.embedding must be HALFVEC(384) NOT NULL. "
                "Existing tables require a separate reviewed migration."
            )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="Check connectivity without writes")
    mode.add_argument("--init", action="store_true", help="Create only missing PTK resource tables")
    args = parser.parse_args()

    engine = None
    try:
        engine = get_engine()
        if args.check:
            check_database(engine)
            print("Database connectivity check passed.")
        else:
            initialize_schema(engine)
            print("PTK resource tables are ready. Existing tables and rows were preserved.")
    except DatabaseSetupError as error:
        print(error, file=sys.stderr)
        return 1
    except ImportError:
        print("Database dependencies are missing. Run uv sync from apps/data.", file=sys.stderr)
        return 1
    except (SQLAlchemyError, ValueError):
        message = (
            "Database connectivity check failed. Check your development connection settings."
            if args.check
            else "Schema initialization failed. Check development database access, "
            "schema permissions, and pgvector support for HALFVEC."
        )
        print(message, file=sys.stderr)
        return 1
    finally:
        if engine is not None:
            engine.dispose()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
