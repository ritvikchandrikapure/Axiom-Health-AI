export const PageHeader = ({ title, description, actions }) => (
  <div className="health-page-heading mb-5 sm:mb-7 flex flex-wrap items-end justify-between gap-3">
    <div className="min-w-0"><h1 className="text-2xl sm:text-3xl">{title}</h1>{description && <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">{description}</p>}</div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>
);
