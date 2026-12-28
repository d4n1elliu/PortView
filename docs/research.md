# Research and AI assistant

[PortView](../README.md) · [User guide](README.md)

Research and the assistant are available to team accounts. To explore sample research without an API key, use the [local research preview](development.md#local-production-preview).

## Research library

On a team account, open **Research** to browse the shared library. Operations and Analysts can upload PDF files with selectable text, Markdown (`.md`) and plain text (`.txt`) up to 10 MB. Portfolio Managers have read-only access. The upload form suggests a title from the filename. Choose the security and document date before saving.

Search checks titles, filenames, tickers and uploader names for the text you enter. It also uses the PostgreSQL full-text index to find related word forms within a single passage. **View passage** opens the strongest match in each document. Library searches do not call the chat model.

Filter by ticker or an inclusive document date range. Each file type shows how many documents match those filters and the search. Switch between cards and a table, or open a security to see its five most recent notes. **Back to library** restores your filters, sort order and page.

In a document, use **Find in document** for a literal phrase or **Jump to passage** to move between sections. Markdown files have a formatted view and a **Source** view. **Copy link** shares the same passage address used by assistant citations. Recipients must sign in to read it.

## AI assistant

Team members can ask questions about portfolio data and research notes. The assistant streams replies and shows which tools it used. AI features are off by default. See [optional research features](development.md#optional-research-features) to enable them.

- **Portfolio figures.** The assistant uses read-only LangChain tools to request figures from the same services as the portfolio pages.
- **The assistant combines three search methods.** It combines vector (pgvector) and PostgreSQL full-text results, then uses a small local model to rerank them. Follow-up questions are rewritten to stand alone before the search.
- **Sources.** PortView builds the citation list from the passages returned by search. The assistant receives document text as quoted material.
- **Conversations are remembered.** They are stored in PostgreSQL with LangGraph's checkpointer, and each one belongs to the user who started it.
- **Usage is capped.** Each user gets 20 requests an hour and 200,000 tokens a day by default.
- **Embeddings and reranking run locally,** so only the chat model needs an API key.

## Measuring search quality

The search evaluation uses 41 questions about the sample research notes. Each cell shows the hit rate and mean reciprocal rank (MRR). An MRR of 1.000 means the right passage always appeared first.

| Search                      | Questions (25) | Keywords (10) | Follow-ups (6) |
| --------------------------- | -------------- | ------------- | -------------- |
| Meaning only                | 100%, 0.900    | 90%, 0.542    | 100%, 0.867    |
| Meaning and words           | 100%, 0.860    | 100%, 0.925   | 100%, 1.000    |
| Meaning and words, reranked | 100%, 0.933    | 100%, 1.000   | 100%, 0.917    |

The library is only ten chunks, so treat these as a guide.

Run `scripts.seed_research` and `scripts.run_evals` from `backend/` in a local checkout. Both depend on `sample_data/`, which the production image excludes along with these tools.

```bash
python -m scripts.run_evals              # Search only
python -m scripts.run_evals --answers    # Evaluates answers and spends API credit
```
