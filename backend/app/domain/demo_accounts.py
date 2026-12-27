from app.domain.permissions import Role

DEMO_ACCOUNTS = [
    {"email": "operations@example.com", "name": "Demo Operations", "role": Role.OPERATIONS},
    {"email": "pm@example.com", "name": "Demo Portfolio Manager", "role": Role.PORTFOLIO_MANAGER},
    {"email": "analyst@example.com", "name": "Demo Analyst", "role": Role.ANALYST},
]
