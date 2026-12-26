class LedgerError(Exception):
    """A rejected change that can be explained to the operator."""


class MissingEntry(LedgerError):
    pass


class InvalidEntry(LedgerError):
    pass


class LedgerConflict(LedgerError):
    pass


class MatchingTrade(LedgerConflict):
    pass
