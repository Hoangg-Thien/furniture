# Spring Boot backend

The backend connects to a PostgreSQL database using the PostgreSQL JDBC driver already declared in `pom.xml`. It exposes a read-only catalog endpoint at `GET http://localhost:8080/api/products` for the React storefront.

## Configure the database

Local development uses PostgreSQL 17 in Docker on port `5440`.

1. Create `.env` in the repository root (ignored by Git) and choose a local password:

```properties
DB_URL=jdbc:postgresql://localhost:5440/furniture
DB_USERNAME=postgres
DB_PASSWORD=<local-password>
```

2. From the repository root, start the database, then the backend:

```powershell
docker compose up -d --wait
cd backend
.mvnw.cmd spring-boot:run
```

On an empty database, startup loads `database/sales.sql`, `database/admin_schema_extension.sql` and the migrations. Do not run `sales.sql` by hand: once `products` has rows, startup skips the admin schema.

To browse the data in DBeaver, create a PostgreSQL connection with host `localhost`, port `5440`, database `furniture`, and the username and password from `.env`.

`docker compose stop` keeps the data. `docker compose down -v` deletes it, and the next backend start loads the seed again.

### Use Supabase or deploy to Render

Set the same three variables to the values from Supabase's **Connection string > Session pooler**, with `DB_URL` in the form `jdbc:postgresql://<pooler-host>:<port>/postgres?sslmode=require`. For the transaction pooler (port `6543`), also append `&prepareThreshold=0`. On Render, set them in the `funistore-api` environment before deploying.

The application uses `ddl-auto: none`, so Hibernate does not create, modify or validate tables. Keep database passwords out of source control and chat.

## Verify

With the backend running, open `http://localhost:8080/api/products` or run `Invoke-RestMethod http://localhost:8080/api/products` in PowerShell. The Vite app defaults to this backend URL; set `VITE_API_BASE_URL` in `frontend/.env` only if it runs elsewhere.

The backend supports customer orders and an administration portal. Staff accounts keep `role=STAFF` and have one business position: `SALES`, `WAREHOUSE`, or `CONTENT`. Admins assign positions in the employee screen. See [the implementation plan and permission matrix](../doc_kehoach/13_PHAN_QUYEN_NHAN_VIEN.md).

Startup applies `staff_permissions.sql` to existing and new databases. Existing staff default to `SALES`; reassign warehouse/content employees as needed. Existing sessions must sign in again. Admin login uses `POST /api/auth/admin/login`; protected APIs require the returned bearer token and read current permissions from the database. Customer login/registration also returns a token for private order/profile APIs.

When bootstrapping an empty database from this checkout, keep both `database/sales.sql` and `database/admin_schema_extension.sql` available next to each other. Startup loads the existing admin schema after the base seed before applying permissions. Test migrations with the isolated QA harness before running against a live database.

Product audit history is enabled by `src/main/resources/product_audit.sql`, applied automatically at startup or manually in Supabase SQL Editor. Admins can read history from the product row's **Lịch sử** button. Product-page and gallery writes record changed fields with the authenticated user in the same transaction; audit failures roll back the database update. RLS is enabled without client policies; keep the backend database role trusted and do not expose audit-table access to client roles. See [scope, migration steps and verification](../doc_kehoach/14_NHAT_KY_SAN_PHAM.md).
