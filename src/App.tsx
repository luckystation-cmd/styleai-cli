import { useState, useEffect, useRef } from 'react';
import { collection, query, where, orderBy, limit, getDocs, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, handleFirestoreError } from './firebase';
import { useUser } from './hooks/useUser';
import { extractDesignSystem, synthesizeUI, ExtractionResult, SynthesisResult } from './services/geminiService';
import { playSound } from './lib/audio';
import { exportToFigmaTokens } from './lib/figma';
import JSZip from 'jszip';
import FileSaver from 'file-saver';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ResultDisplay } from './components/ResultDisplay';
import { Footer } from './components/Footer';
import { InfoModal, RechargeModal } from './components/Modals';
import { Probe, OperationType } from './types';
import { BrowserRouter as Router, Routes, Route, useNavigate } from 'react-router-dom';
import { CLILandingPage } from './components/CLILandingPage';

type Skill = 'basic' | 'detailed' | 'rebuild';
type OutputFormat = 'markdown' | 'tailwind' | 'css' | 'synthesis' | 'tokens';

function MainApp() {
  const { 
    user, 
    credits, 
    isLoading: isAuthLoading, 
    signIn: handleLogin, 
    signOut: handleLogout, 
    deductCredit, 
    rechargeCredits 
  } = useUser();

  const [url, setUrl] = useState('');
  const [skill, setSkill] = useState<Skill>('rebuild');
  const [shouldSynthesize, setShouldSynthesize] = useState(true);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const [synthesis, setSynthesis] = useState<SynthesisResult | null>(null);
  const [activeFormat, setActiveFormat] = useState<OutputFormat>('markdown');
  const [extractedColors, setExtractedColors] = useState<string[]>([]);
  const [stats, setStats] = useState(14329);
  const [copying, setCopying] = useState(false);
  const [selectedInfo, setSelectedInfo] = useState<{ title: string; content: string } | null>(null);
  const [isTopUpOpen, setIsTopUpOpen] = useState(false);
  const [isSubmittingTopUp, setIsSubmittingTopUp] = useState(false);
  const [recentProbes, setRecentProbes] = useState<Probe[]>([]);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window !== 'undefined') {
      return (localStorage.getItem('style-ai-theme') as 'dark' | 'light') || 'dark';
    }
    return 'dark';
  });
  
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = window.document.documentElement;
    if (theme === 'light') {
      root.classList.add('theme-light');
    } else {
      root.classList.remove('theme-light');
    }
    localStorage.setItem('style-ai-theme', theme);
  }, [theme]);

  // Fetch recent probes when user changes
  useEffect(() => {
    if (!user) {
      setRecentProbes([]);
      return;
    }

    const fetchProbes = async () => {
      if (!user) return;
      
      try {
        const q = query(
          collection(db, 'probes'),
          where('userId', '==', user.uid),
          orderBy('timestamp', 'desc'),
          limit(6)
        );
        
        const querySnapshot = await getDocs(q);
        const probes: Probe[] = [];
        querySnapshot.forEach((doc) => {
          probes.push({ id: doc.id, ...doc.data() } as Probe);
        });
        setRecentProbes(probes);
      } catch (error) {
        console.warn("Failed to fetch probes:", error);
        try {
          handleFirestoreError(error, OperationType.LIST, 'probes');
        } catch (e) {
          // Silent catch to follow instructions of throwing but not crashing UI
        }
      }
    };

    fetchProbes();
  }, [user]);

  useEffect(() => {
    fetch('/api/stats')
      .then(res => res.json())
      .then(data => setStats(data.count))
      .catch(() => {});
  }, []);

  const addLog = (msg: string) => {
    setLogs(prev => [...prev, `${new Date().toLocaleTimeString()} - ${msg}`]);
  };

  const handleTopUpSubmit = async () => {
    setIsSubmittingTopUp(true);
    const success = await rechargeCredits();
    if (success) {
      setIsTopUpOpen(false);
      setSelectedInfo({
        title: "Energy Reflected",
        content: "Neural allocation synchronized. +10 credits have been added to your core balance."
      });
    }
    setIsSubmittingTopUp(false);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url) return;

    if (!user) {
      setSelectedInfo({
        title: "Authorization Required",
        content: "Please log in with your Google account to access the neural extraction core."
      });
      return;
    }

    if (credits !== null && credits <= 0) {
      setSelectedInfo({
        title: "Credit Depleted",
        content: "Your neural allocation has been exhausted. Please reconnect later for re-synchronization."
      });
      return;
    }

    setIsAnalyzing(true);
    setResult(null);
    setSynthesis(null);
    setLogs(['Initializing analysis engine...']);
    playSound('scan');

    try {
      addLog(`Connecting to ${url}...`);
      const success = await deductCredit();
      if (!success) throw new Error("Neural allocation exhausted. Please recharge.");
      
      const response = await fetch('/api/analyze-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Scraping protocol failed');
      }

      const { designData, screenshot } = await response.json();
      if (screenshot) {
        addLog('Visual biometric snapshot captured (WebP).');
      } else {
        addLog('Warning: Snapshot protocol offline. Using structural signature only.');
      }
      
      addLog(`Initializing ${skill.toUpperCase()} neural scan...`);
      const extraction = await extractDesignSystem(url, designData, screenshot, skill);
      
      // Inject the rich, deep-scraped designData into tokens for the user to examine
      extraction.tokens = {
        ...extraction.tokens,
        ...designData
      };
      
      setResult(extraction);
      setExtractedColors(extraction.tokens.colors);
      
      // Save to recent probes in Firestore
      try {
        addLog('Archiving extraction data...');
        const siteName = url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0].split('.')[0];
        const newProbeData = {
          userId: user.uid,
          url: url,
          siteName: siteName.toUpperCase(),
          // Temporarily removing screenshotUrl from Firestore save to avoid 1MB document limit
          // which often causes "Missing or insufficient permissions" error for large base64 strings
          timestamp: serverTimestamp()
        };
        const docRef = await addDoc(collection(db, 'probes'), newProbeData);
        // Optimistic update for local UI (we can keep the screenshot in memory)
        const optimisticProbe = { 
          id: docRef.id, 
          ...newProbeData,
          screenshotUrl: screenshot, // Keep in memory for the current session list
          timestamp: { toDate: () => new Date() } 
        } as unknown as Probe;
        setRecentProbes(prev => [optimisticProbe, ...prev].slice(0, 6));
      } catch (err) {
        console.warn("Failed to archive probe history:", err);
        addLog('Note: History archive failed (data volume limit), continuing extraction...');
      }
      
      if (shouldSynthesize || skill === 'rebuild') {
        addLog(skill === 'rebuild' ? 'Initiating Visual Rebuild synthesis...' : 'Synthesizing neural UI component...');
        const synResult = await synthesizeUI(extraction, url);
        setSynthesis(synResult);
        setActiveFormat('synthesis');
        addLog('Neural UI synthesis finalized.');
      } else {
        addLog('Neural extraction finalized.');
      }
      
      playSound('success');

      setStats(prev => prev + 1);

    } catch (err: any) {
      addLog(`Error: ${err.message}`);
      playSound('error');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleCopy = () => {
    if (!result && !synthesis) return;
    let content = "";
    if (activeFormat === 'synthesis' && synthesis) {
      content = synthesis.code;
    } else if (result) {
      if (activeFormat === 'markdown') content = result.markdown;
      else if (activeFormat === 'tailwind') content = result.tailwind;
      else if (activeFormat === 'css') content = result.cssVariables;
      else if (activeFormat === 'tokens') content = JSON.stringify(result.tokens, null, 2);
    }
    if (!content) return;
    playSound('click');
    navigator.clipboard.writeText(content);
    setCopying(true);
    setTimeout(() => setCopying(false), 2000);
  };

  const handleDownload = () => {
    if (!result && !synthesis) return;
    let content = "";
    let ext = "";

    if (activeFormat === 'synthesis' && synthesis) {
      content = synthesis.code;
      ext = "tsx";
    } else if (result) {
      if (activeFormat === 'markdown') { content = result.markdown; ext = 'md'; }
      else if (activeFormat === 'tailwind') { content = result.tailwind; ext = 'ts'; }
      else if (activeFormat === 'css') { content = result.cssVariables; ext = 'css'; }
      else if (activeFormat === 'tokens') { content = JSON.stringify(result.tokens, null, 2); ext = 'json'; }
    }

    if (!content) return;
    playSound('click');
    const blob = new Blob([content], { type: 'text/plain' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `DESIGN_SYSTEM_${activeFormat.toUpperCase()}.${ext}`;
    a.click();
    URL.revokeObjectURL(blobUrl);
  };

  const handleExportFigma = () => {
    if (!result || !result.tokens) return;
    playSound('click');
    
    addLog('Generating Tokens Studio format for Figma...');
    const figmaJson = exportToFigmaTokens(result.tokens);
    const blob = new Blob([figmaJson], { type: 'application/json' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `figma-tokens.json`;
    a.click();
    URL.revokeObjectURL(blobUrl);
    addLog('Exported to Figma (Tokens Studio) successfully.');
  };

  const handleExportZip = async () => {
    if (!result) return;
    playSound('click');
    
    addLog('Generating complete neural project structure...');
    const zip = new JSZip();
    const siteName = url.replace(/^https?:\/\//, '').split('/')[0].toUpperCase() || 'STYLE_AI';
    const folderName = `style-ai-rebuild-${siteName.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
    const project = zip.folder(folderName);
    
    if (project) {
      // 1. Root Boilerplate
      project.file(".gitignore", `node_modules
dist
.env
.DS_Store`);

      project.file("tsconfig.json", JSON.stringify({
        compilerOptions: {
          target: "ESNext",
          useDefineForClassFields: true,
          lib: ["DOM", "DOM.Iterable", "ESNext"],
          allowJs: false,
          skipLibCheck: true,
          esModuleInterop: false,
          allowSyntheticDefaultImports: true,
          strict: true,
          forceConsistentCasingInFileNames: true,
          module: "ESNext",
          moduleResolution: "Node",
          resolveJsonModule: true,
          isolatedModules: true,
          noEmit: true,
          jsx: "react-jsx"
        },
        include: ["src"]
      }, null, 2));

      project.file("package.json", JSON.stringify({
        name: folderName,
        private: true,
        version: "0.0.0",
        type: "module",
        scripts: {
          "dev": "vite",
          "build": "tsc && vite build",
          "preview": "vite preview"
        },
        dependencies: {
          "react": "^18.2.0",
          "react-dom": "^18.2.0",
          "lucide-react": "^0.344.0",
          "motion": "^12.0.0",
          "clsx": "^2.1.0",
          "tailwind-merge": "^2.2.1"
        },
        devDependencies: {
          "@types/react": "^18.2.66",
          "@types/react-dom": "^18.2.22",
          "@vitejs/plugin-react": "^4.2.1",
          "autoprefixer": "^10.4.18",
          "postcss": "^8.4.35",
          "tailwindcss": "^3.4.1",
          "typescript": "^5.2.2",
          "vite": "^5.2.2"
        }
      }, null, 2));

      project.file("vite.config.ts", `import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
})`);

      project.file("index.html", `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/vite.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Style AI - ${siteName} Rebuild</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`);

      project.file("postcss.config.js", `export default {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
}`);

      let tailwindConfigString = result.tailwind;
      if (!tailwindConfigString.includes('content:')) {
        tailwindConfigString = tailwindConfigString.replace(/(module\.exports\s*=\s*{|export\s+default\s*{)/, (match) => `${match}\n  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],`);
      }
      project.file("tailwind.config.js", tailwindConfigString);
      project.file("design-tokens.json", JSON.stringify(result.tokens, null, 2));

      // 2. Source Code
      const src = project.folder("src");
      if (src) {
        src.file("main.tsx", `import React from 'react'
import ReactDom from 'react-dom/client'
import App from './App.tsx'
import './index.css'

ReactDom.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)`);

        src.file("index.css", `@tailwind base;
@tailwind components;
@tailwind utilities;

:root {
${result.cssVariables}
}

body {
  margin: 0;
  padding: 0;
  overflow-x: hidden;
}
`);

        src.file("App.tsx", `import VisualRebuild from './components/VisualRebuild';

function App() {
  return (
    <div className="min-h-screen">
      <VisualRebuild />
    </div>
  );
}

export default App;`);

        src.file("lib/utils.ts", `import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}`);

        const components = src.folder("components");
        if (components && synthesis) {
          components.file("VisualRebuild.tsx", synthesis.code);
        }
      }

      // 3. Documentation
      project.file("DESIGN_SYSTEM.md", result.markdown);
      project.file("README.md", `# Style AI Export: ${siteName}

This project was generated by **Style AI**. It is a neural reconstruction of ${url}.

## Quick Start

1. **Install dependencies**:
   \`\`\`bash
   npm install
   \`\`\`

2. **Start the development server**:
   \`\`\`bash
   npm run dev
   \`\`\`

3. **Open the app**:
   Navigate to the local URL provided by Vite (usually \`http://localhost:5173\`).

## Structure

- \`src/components/VisualRebuild.tsx\`: The primary synthesized component.
- \`tailwind.config.js\`: Extracted design system tokens.
- \`src/index.css\`: Extracted global CSS variables.
- \`DESIGN_SYSTEM.md\`: Technical documentation of the extracted site.
`);
      
      const content = await zip.generateAsync({ type: "blob" });
      FileSaver.saveAs(content, `${folderName}.zip`);
      addLog('Neural project archive transmitted and ready for deployment.');
    }
  };

  return (
    <div className="min-h-screen bg-bg text-text-main flex flex-col font-sans selection:bg-electric selection:text-white overflow-x-hidden">
      <Header 
        user={user} 
        credits={credits} 
        theme={theme} 
        setTheme={setTheme} 
        handleLogin={handleLogin} 
        handleLogout={handleLogout}
        openTopUp={() => setIsTopUpOpen(true)}
      />

      <main className="flex-1 flex flex-col items-center">
        <div className="fixed inset-0 pointer-events-none z-0">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1200px] h-[600px] bg-electric/5 blur-[150px] rounded-full" />
        </div>

        <Hero 
          url={url} 
          setUrl={setUrl} 
          skill={skill} 
          setSkill={setSkill} 
          shouldSynthesize={shouldSynthesize}
          setShouldSynthesize={setShouldSynthesize}
          isAnalyzing={isAnalyzing} 
          handleGenerate={handleGenerate} 
          recentProbes={recentProbes}
        />

        <ResultDisplay 
          url={url}
          result={result}
          synthesis={synthesis}
          isAnalyzing={isAnalyzing}
          activeFormat={activeFormat}
          setActiveFormat={setActiveFormat}
          extractedColors={extractedColors}
          logs={logs}
          logEndRef={logEndRef}
          copying={copying}
          handleCopy={handleCopy}
          handleDownload={handleDownload}
          handleExportZip={handleExportZip}
          handleExportFigma={handleExportFigma}
        />
      </main>

      <Footer onOpenInfo={(title, content) => setSelectedInfo({ title, content })} />

      <InfoModal 
        info={selectedInfo} 
        isAuthenticated={!!user} 
        onClose={() => setSelectedInfo(null)} 
        onLogin={handleLogin}
      />

      <RechargeModal 
        isOpen={isTopUpOpen} 
        isSubmitting={isSubmittingTopUp} 
        onClose={() => setIsTopUpOpen(false)} 
        onSubmit={handleTopUpSubmit} 
      />
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<MainApp />} />
        <Route path="/cli" element={<CLILandingPage />} />
      </Routes>
    </Router>
  );
}

