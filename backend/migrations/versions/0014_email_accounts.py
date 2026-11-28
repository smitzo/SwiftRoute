"""Accounts keyed by email: office days, driver assignments and customer deliveries."""

import sqlalchemy as sa
from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

# SQLite rebuilds a table to drop a column; unnamed checks must be restated to survive.
CHECKS = {
    "drivers": ["shift_start >= 0 AND shift_end <= 1440 AND shift_end > shift_start"],
    "deliveries": ["status IN ('out_for_delivery', 'delivered')"],
}
EMAIL_COLUMNS = (
    ("runs", "owner_email"),
    ("drivers", "email"),
    ("deliveries", "customer_email"),
)


def add_email_reference(table, column):
    if op.get_bind().dialect.name == "sqlite":
        # SQLite cannot add a constraint to an existing table, but accepts it inline.
        op.execute(
            f"ALTER TABLE {table} ADD COLUMN {column} VARCHAR(254) REFERENCES accounts (email)"
        )
    else:
        op.add_column(table, sa.Column(column, sa.String(254), nullable=True))
        op.create_foreign_key(f"fk_{table}_{column}", table, "accounts", [column], ["email"])
    op.create_index(f"ix_{table}_{column}", table, [column])


def upgrade():
    op.create_table(
        "accounts",
        sa.Column("email", sa.String(254), primary_key=True),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("signed_up_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "account_sessions",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column(
            "email", sa.String(254), sa.ForeignKey("accounts.email"), nullable=False, index=True
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    for table, column in EMAIL_COLUMNS:
        add_email_reference(table, column)
    op.create_index("uq_run_owner_day", "runs", ["owner_email", "service_date"], unique=True)
    op.create_index("uq_driver_run_email", "drivers", ["run_id", "email"], unique=True)
    op.create_table(
        "office_links",
        sa.Column("token_hash", sa.String(64), primary_key=True),
        sa.Column("run_id", sa.String(32), sa.ForeignKey("runs.id"), nullable=False, index=True),
        sa.Column("session_hash", sa.String(64), nullable=False, index=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("office_links")
    op.drop_index("uq_driver_run_email", table_name="drivers")
    op.drop_index("uq_run_owner_day", table_name="runs")
    for table, column in reversed(EMAIL_COLUMNS):
        op.drop_index(f"ix_{table}_{column}", table_name=table)
        checks = tuple(sa.CheckConstraint(rule) for rule in CHECKS.get(table, []))
        with op.batch_alter_table(table, table_args=checks) as batch:
            if op.get_bind().dialect.name != "sqlite":
                batch.drop_constraint(f"fk_{table}_{column}", type_="foreignkey")
            batch.drop_column(column)
    op.drop_table("account_sessions")
    op.drop_table("accounts")
