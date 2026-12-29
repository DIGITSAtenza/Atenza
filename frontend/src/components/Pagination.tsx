interface PaginationProps {
  page: number
  pages: number
  onChange: (page: number) => void
}

export function Pagination({ page, pages, onChange }: PaginationProps) {
  if (pages <= 1) { return null }
  return (
    <nav className="action-buttons" aria-label="Results pages">
      <button type="button" className="btn btn-ghost" disabled={page <= 0}
        onClick={() => onChange(page - 1)}>Previous</button>
      <span role="status">Page {page + 1} of {pages}</span>
      <button type="button" className="btn btn-ghost" disabled={page + 1 >= pages}
        onClick={() => onChange(page + 1)}>Next</button>
    </nav>
  )
}
