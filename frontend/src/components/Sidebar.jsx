import {
  Scale,
  LayoutDashboard,
  ClipboardCheck,
  Columns3,
  History,
} from 'lucide-react';

function Sidebar({ activePage, setActivePage }) {
  const items = [
    { name: 'Dashboard', icon: LayoutDashboard },
    { name: 'Evaluate', icon: ClipboardCheck },
    { name: 'Comparison', icon: Columns3 },
    { name: 'History', icon: History },
  ];

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <div className="brand">
          <Scale size={22} strokeWidth={2} aria-hidden="true" />
          <span>Verdict AI</span>
        </div>
        <p className="brand-tagline">Compare AI answers with confidence.</p>
      </div>
      <nav className="sidebar-nav" aria-label="Main navigation">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.name;

          return (
            <button
              key={item.name}
              type="button"
              className={isActive ? 'nav-link active' : 'nav-link'}
              onClick={() => setActivePage(item.name)}
            >
              <Icon size={18} strokeWidth={2} aria-hidden="true" />
              <span>{item.name}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}

export default Sidebar;
