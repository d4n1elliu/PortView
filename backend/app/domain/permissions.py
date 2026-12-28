from enum import StrEnum


class Role(StrEnum):
    OPERATIONS = "operations"
    PORTFOLIO_MANAGER = "portfolio_manager"
    ANALYST = "analyst"
    PERSONAL = "personal"


class Permission(StrEnum):
    IMPORT_TRADES = "import_trades"
    EXPORT_LEDGERS = "export_ledgers"
    EXPORT_STATEMENTS = "export_statements"
    EXPORT_TRADES = "export_trades"
    MANAGE_SECURITIES = "manage_securities"
    MANAGE_TARGETS = "manage_targets"
    UPLOAD_RESEARCH = "upload_research"


ROLE_PERMISSIONS: dict[Role, frozenset[Permission]] = {
    Role.OPERATIONS: frozenset(
        {
            Permission.IMPORT_TRADES,
            Permission.EXPORT_LEDGERS,
            Permission.EXPORT_STATEMENTS,
            Permission.EXPORT_TRADES,
            Permission.MANAGE_SECURITIES,
            Permission.UPLOAD_RESEARCH,
            Permission.MANAGE_TARGETS,
        }
    ),
    Role.PORTFOLIO_MANAGER: frozenset(
        {
            Permission.EXPORT_LEDGERS,
            Permission.EXPORT_STATEMENTS,
            Permission.EXPORT_TRADES,
            Permission.MANAGE_TARGETS,
        }
    ),
    Role.ANALYST: frozenset({Permission.UPLOAD_RESEARCH}),
    Role.PERSONAL: frozenset(
        {
            Permission.IMPORT_TRADES,
            Permission.EXPORT_LEDGERS,
            Permission.EXPORT_STATEMENTS,
            Permission.EXPORT_TRADES,
            Permission.MANAGE_TARGETS,
        }
    ),
}


def permissions_of(role: str) -> frozenset[Permission]:
    return ROLE_PERMISSIONS[Role(role)]
