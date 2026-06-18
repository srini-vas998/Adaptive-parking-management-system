import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ParkingSquare, LayoutDashboard, Map, Settings, LogOut, Menu, X, ArrowLeft } from 'lucide-react';
import { useState } from 'react';
import useStore from '../store/useStore';

const navItems = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/navigation', icon: Map, label: 'Navigate' },
];

const adminItems = [
  { to: '/admin', icon: Settings, label: 'Admin' },
];

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useStore();
  const isAdmin = user?.role === 'admin';
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path) => location.pathname.startsWith(path);

  const NavLink = ({ to, icon: Icon, label }) => (
    <Link
      to={to}
      onClick={() => setMobileOpen(false)}
      className={[
        'flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors',
        isActive(to)
          ? 'bg-blue-600 text-white'
          : 'text-gray-400 hover:text-white hover:bg-gray-800',
      ].join(' ')}
    >
      <Icon size={16} />
      {label}
    </Link>
  );

  return (
    <header className="sticky top-0 z-50 bg-glass border-b border-gray-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">

          {/* Back button + Logo */}
          <div className="flex items-center gap-2">
            {location.pathname !== '/dashboard' && (
              <button
                onClick={() => navigate(-1)}
                className="flex items-center gap-1.5 text-gray-400 hover:text-white hover:bg-gray-800 px-2.5 py-1.5 rounded-lg transition-all text-sm font-medium"
                title="Go back"
              >
                <ArrowLeft size={16} />
                <span className="hidden sm:inline">Back</span>
              </button>
            )}
            <Link to="/dashboard" className="flex items-center gap-2">
              <div className="p-1.5 bg-blue-600 rounded-lg">
                <ParkingSquare size={20} className="text-white" />
              </div>
              <span className="font-bold text-white text-gradient hidden sm:block">APMS</span>
            </Link>
          </div>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-1">
            {[...navItems, ...(isAdmin ? adminItems : [])].map((item) => (
              <NavLink key={item.to} {...item} />
            ))}
          </nav>

          {/* Right side */}
          <div className="flex items-center gap-3">
            <div className="hidden md:flex flex-col items-end">
              <span className="text-xs font-medium text-white">{user?.name || 'User'}</span>
              <span className="text-xs text-gray-500">{user?.role}</span>
            </div>
            <button
              onClick={handleLogout}
              className="hidden md:flex items-center gap-1 text-gray-400 hover:text-white transition-colors text-sm"
              title="Logout"
            >
              <LogOut size={16} />
            </button>
            <button
              onClick={() => setMobileOpen(!mobileOpen)}
              className="md:hidden text-gray-400 hover:text-white"
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {/* Mobile nav */}
        {mobileOpen && (
          <div className="md:hidden pb-4 flex flex-col gap-1">
            {[...navItems, ...(isAdmin ? adminItems : [])].map((item) => (
              <NavLink key={item.to} {...item} />
            ))}
            <button
              onClick={handleLogout}
              className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
            >
              <LogOut size={16} />
              Logout
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
