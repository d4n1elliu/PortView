// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ResearchDocumentDetail } from '../../api/types'
import ResearchDocumentView from './ResearchDocumentView'

const DOCUMENT: ResearchDocumentDetail = {
  id: 12,
  title: 'BHP iron ore outlook',
  file_name: 'bhp-outlook.pdf',
  ticker: 'BHP',
  document_date: '2026-11-13',
  chunk_count: 2,
  uploaded_by: 'Demo Analyst',
  created_at: '2026-11-14T03:00:00Z',
  chunks: [
    { id: 101, position: 1, text: 'Iron ore prices rose.' },
    { id: 102, position: 2, text: 'Costs were flat.' },
  ],
}

const scrollIntoView = vi.fn()

function renderView(document: ResearchDocumentDetail, highlightedPosition: number | null) {
  render(
    <MemoryRouter>
      <ResearchDocumentView document={document} highlightedPosition={highlightedPosition} />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  scrollIntoView.mockClear()
})

describe('ResearchDocumentView', () => {
  it('shows the details of the document, with its ticker as a link', () => {
    renderView(DOCUMENT, null)

    expect(screen.getByRole('link', { name: 'BHP' }).getAttribute('href')).toBe('/securities/BHP')
    expect(screen.getByText('bhp-outlook.pdf')).toBeTruthy()
    expect(screen.getByText('13 Nov 2026')).toBeTruthy()
  })

  it('labels passages while retaining the original citation anchors', () => {
    renderView(DOCUMENT, null)

    const chunks = screen.getByRole('list', { name: 'Passages' }).querySelectorAll('li')
    expect([...chunks].map((chunk) => chunk.id)).toEqual(['chunk-1', 'chunk-2'])
    expect(screen.getByRole('link', { name: 'Passage 2' }).getAttribute('href')).toBe('/#chunk-2')
    expect(screen.getByText('2 passages')).toBeTruthy()
  })

  it('marks the highlighted chunk and scrolls to it', () => {
    renderView(DOCUMENT, 2)

    const marked = document.querySelectorAll('[aria-current="true"]')
    expect([...marked].map((chunk) => chunk.id)).toEqual(['chunk-2'])
    expect(scrollIntoView).toHaveBeenCalledOnce()
    expect(document.activeElement?.id).toBe('chunk-2')
  })

  it('marks nothing and does not scroll without a highlighted chunk', () => {
    renderView(DOCUMENT, null)

    expect(document.querySelectorAll('[aria-current="true"]')).toHaveLength(0)
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('finds literal text and never treats the text of the file as markup', () => {
    renderView(
      {
        ...DOCUMENT,
        chunks: [
          ...DOCUMENT.chunks,
          { id: 103, position: 3, text: 'Revenue [Q2] +5% <img src=x>' },
        ],
      },
      null,
    )
    const input = screen.getByRole('searchbox')
    fireEvent.change(input, { target: { value: '[q2] +5%' } })
    const passages = within(screen.getByRole('list', { name: 'Passages' }))
    expect(passages.getAllByRole('listitem')).toHaveLength(1)
    expect(passages.getByText('[Q2] +5%').tagName).toBe('MARK')
    expect(passages.queryByRole('img')).toBeNull()
    expect(passages.getByRole('link').getAttribute('href')).toBe('/#chunk-3')
    fireEvent.change(input, { target: { value: 'not in document' } })
    expect(screen.getByText('No passages match this search.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
  })

  it('formats basic Markdown, leaves embedded content inert and keeps the exact source', () => {
    const text = '## Production\n\n**Output** rose.\n\n- Rail\n- Freight\n\n<img src=x>'
    renderView(
      {
        ...DOCUMENT,
        file_name: 'outlook.MD',
        chunk_count: 1,
        chunks: [{ id: 4, position: 1, text }],
      },
      1,
    )
    const passage = document.getElementById('chunk-1')!
    expect(within(passage).getByRole('heading', { name: 'Production' })).toBeTruthy()
    expect(within(passage).getByText('Output').tagName).toBe('STRONG')
    expect(within(passage).getAllByRole('listitem')).toHaveLength(2)
    expect(passage.querySelector('img')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Source' }))
    expect(passage.querySelector('p')?.textContent).toBe(text)
    expect(passage.getAttribute('aria-current')).toBe('true')
  })

  it('keeps an overlapping heading with its paragraph without changing the source', () => {
    renderView(
      {
        ...DOCUMENT,
        file_name: 'outlook.md',
        chunks: [
          { id: 1, position: 1, text: 'Earlier section.\n\n## Copper' },
          { id: 2, position: 2, text: '## Copper\n\nProduction increased.' },
        ],
      },
      null,
    )
    expect(screen.getByRole('heading', { name: 'Copper' }).closest('li')?.id).toBe('chunk-2')
    fireEvent.click(screen.getByRole('button', { name: 'Source' }))
    expect(screen.getAllByText(/## Copper/)).toHaveLength(2)
  })

  it('copies the original stable citation URL', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    renderView(DOCUMENT, null)
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to passage 2' }))
    await screen.findByRole('button', { name: 'Copied to passage 2' })
    expect(writeText).toHaveBeenCalledWith(window.location.origin + '/research/12#chunk-2')
  })

  it('offers a selectable link when the clipboard is unavailable', async () => {
    vi.stubGlobal('navigator', {})
    renderView(DOCUMENT, null)
    fireEvent.click(screen.getByRole('button', { name: 'Copy link to passage 1' }))
    const input = (await screen.findByRole('textbox', {
      name: 'Copy this link to passage 1',
    })) as HTMLInputElement
    expect(input.value).toBe(window.location.origin + '/research/12#chunk-1')
    input.focus()
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(input.value.length)
  })

  it('explains a missing citation without hiding the document', () => {
    renderView(DOCUMENT, 999)
    expect(screen.getByText(/This passage could not be found/)).toBeTruthy()
    expect(screen.getByText('Costs were flat.')).toBeTruthy()
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('says so when the document has no text yet', () => {
    renderView({ ...DOCUMENT, chunk_count: 0, chunks: [] }, null)

    expect(screen.getByText('This document has no text to show yet.')).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Passages' })).toBeNull()
  })
})
