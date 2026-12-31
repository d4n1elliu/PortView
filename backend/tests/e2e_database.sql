-- Install pgvector as the bootstrap user so the API can run with row security.
\connect portview_e2e_test
\getenv test_password POSTGRES_PASSWORD
CREATE EXTENSION IF NOT EXISTS vector;
CREATE ROLE portfolio LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD :'test_password';
GRANT CREATE ON SCHEMA public TO portfolio;
