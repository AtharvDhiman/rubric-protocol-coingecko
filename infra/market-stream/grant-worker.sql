-- Run as the table owner with -v stream_role=<dedicated login role>.
-- The application migration must already have created both tables.
BEGIN;
GRANT USAGE ON SCHEMA public TO :"stream_role";
GRANT SELECT, INSERT, UPDATE ON TABLE public."MarketStreamHealth" TO :"stream_role";
GRANT SELECT, INSERT, DELETE ON TABLE public."MarketStreamEvent" TO :"stream_role";
COMMIT;
