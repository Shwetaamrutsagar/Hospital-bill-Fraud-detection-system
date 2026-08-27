"""FastAPI backend for the MediGuard reviewer dashboard.

Reads the same Delta tables the Streamlit dashboard reads (verdicts, decisions,
corpus) and the same config.yaml — but over HTTP, so the React frontend can reach
them. Reuses app.review_logic and app.analytics so the numbers never diverge from
the Streamlit app.
"""
