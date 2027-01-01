interface TopBarProps {
  repositoryName: string | null;
}

export function TopBar({ repositoryName }: TopBarProps) {
  return (
    <header className="cs-topbar">
      <div className="cs-brand">
        <span className="cs-brand-mark" aria-hidden="true" />
        <span className="cs-brand-name">ChangeScope</span>
        <span className="cs-brand-tag">M3 Graph Engine</span>
      </div>
      <div className="cs-topbar-meta">
        {repositoryName ? `Repository: ${repositoryName}` : 'Developer Intelligence Platform'}
      </div>
    </header>
  );
}
