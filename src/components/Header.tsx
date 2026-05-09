import { Zap, Sun, Moon, User, LogOut, Menu, Terminal } from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import { motion } from 'motion/react';
import { Link } from 'react-router-dom';

interface HeaderProps {
  user: FirebaseUser | null;
  credits: number | null;
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  handleLogin: () => void;
  handleLogout: () => void;
  openTopUp: () => void;
}

export function Header({ 
  user, 
  credits, 
  theme, 
  setTheme, 
  handleLogin, 
  handleLogout, 
  openTopUp 
}: HeaderProps) {
  return (
    <motion.header 
      initial={{ y: -100, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
      className="w-full px-8 py-6 flex items-center justify-between relative z-50 border-b border-border-main backdrop-blur-md bg-bg/50"
    >
      <div className="flex items-center gap-3 group cursor-pointer">
        <motion.div 
          whileHover={{ scale: 1.05, rotate: -3 }}
          whileTap={{ scale: 0.95 }}
          className="w-10 h-10 bg-electric flex items-center justify-center shadow-[0_0_20px_rgba(6,182,212,0.5)] transform -skew-x-12"
        >
          <Zap className="w-6 h-6 text-white skew-x-12" />
        </motion.div>
        <div className="flex flex-col">
          <h1 className="text-xl font-black tracking-tighter uppercase leading-none text-text-main">style<span className="text-electric">AI</span></h1>
          <span className="text-[7px] font-black tracking-[0.4em] text-electric/50 uppercase">Neural Interface v4.0</span>
        </div>
      </div>
      
      <div className="hidden md:flex items-center gap-8 text-[10px] font-black uppercase tracking-[0.2em] text-text-muted">
        <Link to="/cli" className="flex items-center gap-2 hover:text-electric transition-colors group p-2">
          <Terminal className="w-4 h-4" /> <span>CLI Tool</span>
        </Link>
        <motion.button 
          whileHover={{ scale: 1.1 }}
          whileTap={{ scale: 0.9 }}
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          className="p-2 border border-border-main hover:border-electric/50 hover:bg-electric/5 transition-all text-text-main rounded-sm flex items-center justify-center"
          title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </motion.button>
        
        {user ? (
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-3 px-3 py-1.5 border border-electric/30 bg-electric/5 rounded-sm h-9">
                <Zap className="w-3.5 h-3.5 text-electric" />
                <span className="text-white font-black tracking-widest leading-none">{credits ?? '...'} CREDITS</span>
              </div>
              <motion.button 
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={openTopUp}
                className="px-3 h-9 bg-electric text-white text-[9px] font-black uppercase tracking-widest hover:bg-white hover:text-bg transition-all rounded-sm flex items-center justify-center shadow-lg shadow-electric/20"
              >
                RECHARGE
              </motion.button>
            </div>
            <div className="flex items-center gap-4 border-l border-border-main pl-6">
              <div className="flex items-center gap-2" id="user-profile">
                {user.photoURL && user.photoURL.trim() !== "" ? (
                  <img src={user.photoURL} className="w-5 h-5 rounded-full border border-electric/40" alt="Avatar" />
                ) : (
                  <User className="w-4 h-4 text-electric" />
                )}
                <span className="text-text-main max-w-[100px] truncate">{user.email}</span>
              </div>
              <motion.button 
                whileHover={{ scale: 1.1, color: '#ef4444' }}
                whileTap={{ scale: 0.9 }}
                onClick={handleLogout}
                className="p-2 text-text-muted hover:text-red-400 transition-colors"
                title="Logout"
                id="logout-button"
              >
                <LogOut className="w-4 h-4" />
              </motion.button>
            </div>
          </div>
        ) : (
          <motion.button 
            whileHover={{ scale: 1.05, boxShadow: '0 0 30px rgba(6,182,212,0.3)' }}
            whileTap={{ scale: 0.95 }}
            onClick={handleLogin}
            className="px-6 py-2 bg-text-main text-bg hover:bg-electric hover:text-white transition-all rounded-sm font-black flex items-center gap-2 shadow-lg"
            id="login-button"
          >
            <User className="w-3.5 h-3.5" /> Access Core
          </motion.button>
        )}
      </div>

      <button className="md:hidden p-2 text-text-main">
        <Menu className="w-6 h-6" />
      </button>
    </motion.header>
  );
}
