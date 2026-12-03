import React from 'react';

// Internal ids are kept stable so existing #/warroom/... links keep working.
export type ActiveTab = 'radar' | 'warroom' | 'studio' | 'sources';

const TABS: { tab: ActiveTab; label: string }[] = [
  { tab: 'radar', label: 'Discover' },
  { tab: 'warroom', label: 'Research' },
  { tab: 'studio', label: 'Script' },
  { tab: 'sources', label: 'Feeds' },
];

export const Navbar: React.FC<{ activeTab: ActiveTab; onTabChange: (tab: ActiveTab) => void; email: string | null }> = ({
  activeTab, onTabChange, email,
}) => (
  <header className="sticky top-0 z-40 bg-page border-b border-line">
    <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-x-8">
      <span className="font-bold py-3">Global Pulse</span>
      <nav aria-label="Main" className="order-last sm:order-none w-full sm:w-auto sm:flex-1 flex justify-between sm:justify-start sm:gap-6">
        {TABS.map(({ tab, label }) => (
          <button
            key={tab}
            onClick={() => onTabChange(tab)}
            aria-current={activeTab === tab ? 'page' : undefined}
            className={`min-h-[44px] sm:min-h-[56px] border-b-2 text-sm font-semibold ${activeTab === tab ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {label}
          </button>
        ))}
      </nav>
      {email && (
        <div className="flex items-center gap-4 text-sm">
          <span className="hidden lg:inline text-muted">{email}</span>
          <a href="/api/auth/logout" className="inline-flex items-center min-h-[44px] text-muted hover:text-ink" aria-label={`Sign out ${email}`}>Sign out</a>
        </div>
      )}
    </div>
  </header>
);
