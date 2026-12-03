CREATE TABLE "contact_requests" (
	"request_id" varchar(32) PRIMARY KEY,
	"full_name" varchar(200) NOT NULL,
	"email" varchar(320),
	"phone" varchar(40),
	"preferred_language" varchar(16) NOT NULL,
	"situation" varchar(32) NOT NULL,
	"help_with" varchar(32) NOT NULL,
	"notes" varchar(2000),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
