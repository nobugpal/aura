import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import { Prompt, ViewMode, Toast, Category, PrismStructure, ArsenalSnippet, EditorTab, EditorRunState, PromptVariable } from './types';
import { db, seedDatabase } from './services/db';
import { useLiveQuery } from 'dexie-react-hooks';
import { Sparkles, Zap, Layers, Search, Save, Box, Terminal, Plus, Trash, RefreshCw, Settings, Play, Command, Grid, Maximize } from './components/Icons';
import type { MuseAirCommand } from './components/MuseAir';
import { soundEngine } from './services/soundEngine';
import { buildSavedPrompt } from './services/workspaceUtils';
import { clearEditorRunState, finishEditorRun, startEditorRun } from './services/editorRuntime';
import { resolvePromptVariables, syncPromptVariables } from './services/variableSystem';

const SynapseTree = lazy(() => import('./components/SynapseTree').then(module => ({ default: module.SynapseTree })));
const TheReactor = lazy(() => import('./components/TheReactor').then(module => ({ default: module.TheReactor })));
const PrismEditor = lazy(() => import('./components/PrismEditor').then(module => ({ default: module.PrismEditor })));
const MuseArsenal = lazy(() => import('./components/MuseArsenal').then(module => ({ default: module.MuseArsenal })));
const MuseAir = lazy(() => import('./components/MuseAir').then(module => ({ default: module.MuseAir })));
const SettingsModal = lazy(() => import('./components/SettingsModal').then(module => ({ default: module.SettingsModal })));

const loadLlmService = () => import('./services/llmService');

const WorkspaceFallback = ({ label }: { label: string }) => (
  <div className="flex h-full w-full items-center justify-center bg-[#0b0c15]/40 text-gray-500">
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-6 py-4 text-[11px] font-mono uppercase tracking-[0.26em]">
      Loading {label}
    </div>
  </div>
);

const SidebarFallback = ({ label }: { label: string }) => (
  <div className="flex h-full w-full items-center justify-center border-l border-white/5 bg-[#0b0c15]/30 text-gray-600">
    <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[10px] font-mono uppercase tracking-[0.24em]">
      {label}
    </div>
  </div>
);

const App = () => {
  // --- Data Loading (Dexie) ---
  const promptsMetadata = useLiveQuery(async () => {
      const all = await db.prompts.orderBy('updatedAt').reverse().toArray();
      return all.map(p => ({
          ...p,
          content: '', 
          versions: [] 
      }));
  }, []) || [];

  const categories = useLiveQuery(() => db.categories.toArray()); 
  const snippets = useLiveQuery(() => db.snippets.toArray()) || [];

  // Seed DB on mount
  useEffect(() => { seedDatabase(); }, []);

  // --- State ---
  const [view, setView] = useState<ViewMode>('architect'); 
  const [tabs, setTabs] = useState<EditorTab[]>(() => {
      try {
          const saved = localStorage.getItem('aura_session_tabs');
          return saved ? JSON.parse(saved) : [];
      } catch(e) { return []; }
  });
  const [activeTabId, setActiveTabId] = useState<string | null>(() => {
       return localStorage.getItem('aura_session_active_id') || null;
  });

  const [isAirOpen, setIsAirOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isZenMode, setIsZenMode] = useState(false); 
  const [tabRunStates, setTabRunStates] = useState<Record<string, EditorRunState>>({});

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [bgStyle, setBgStyle] = useState(() => localStorage.getItem('aura_theme') || 'bg-noise');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tabsRef = useRef<EditorTab[]>(tabs);
  const runControllersRef = useRef<Record<string, AbortController>>({});

  // --- Persistence ---
  useEffect(() => { localStorage.setItem('aura_session_tabs', JSON.stringify(tabs)); }, [tabs]);
  useEffect(() => { 
      if (activeTabId) localStorage.setItem('aura_session_active_id', activeTabId);
      else localStorage.removeItem('aura_session_active_id');
  }, [activeTabId]);
  useEffect(() => {
      localStorage.setItem('aura_theme', bgStyle);
      document.body.className = `antialiased overflow-hidden h-screen w-screen selection:bg-neon-purple selection:text-white ${bgStyle}`;
  }, [bgStyle]);
  useEffect(() => {
      tabsRef.current = tabs;
  }, [tabs]);

  // --- Global Keyboard Shortcuts ---
  useEffect(() => {
      const handleGlobalKeyDown = (e: KeyboardEvent) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
              e.preventDefault();
              setIsAirOpen(prev => !prev);
              soundEngine.play('click');
          }
          if ((e.metaKey || e.ctrlKey) && e.key === 's') {
              e.preventDefault();
              saveActiveTab();
          }
          if (e.key === 'Escape') {
              if (isAirOpen) setIsAirOpen(false);
              if (isSettingsOpen) setIsSettingsOpen(false);
          }
      };
      window.addEventListener('keydown', handleGlobalKeyDown);
      return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [activeTabId, tabs, isAirOpen, isSettingsOpen]);

  // --- Helpers ---
  const triggerHaptic = (pattern: number | number[] = 10) => {
      if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pattern);
  };

  const showToast = (message: string, type: 'success' | 'warning' | 'info' = 'success') => {
      const id = Date.now().toString() + Math.random();
      setToasts(prev => [...prev, { id, message, type }]);
      setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3000);
      if (type === 'success') soundEngine.play('success');
      if (type === 'warning') soundEngine.play('error');
  };

  const isAbortError = (error: unknown): error is Error => {
      return error instanceof Error && (error.name === 'AbortError' || error.message === 'Execution cancelled');
  };

  const saveActiveTab = async () => {
      if (!activeTabId) return;
      const tab = tabs.find(t => t.id === activeTabId);
      if (!tab) return;

      try {
          const existingPrompt = tab.originalPromptId ? await db.prompts.get(tab.originalPromptId) : undefined;
          const promptData = buildSavedPrompt({
              tab,
              existingPrompt,
              now: Date.now()
          });
          await db.prompts.put(promptData);
          setTabs(prev => prev.map(t => t.id === tab.id ? {
              ...t,
              isDirty: false,
              originalPromptId: promptData.id,
              variables: promptData.variables,
              versions: promptData.versions
          } : t));
          showToast("Synapse Saved", "success");
      } catch (e) {
          showToast("Save Failed", "warning");
      }
  };

  const getCategoryTree = () => {
      if (!categories) return [];
      const map = new Map<string, Category>();
      const roots: Category[] = [];
      const raw = JSON.parse(JSON.stringify(categories)) as Category[];
      raw.forEach(c => { c.children = []; map.set(c.id, c); });
      raw.forEach(c => {
          if (c.parentId && map.has(c.parentId)) {
              map.get(c.parentId)?.children.push(c);
          } else {
              roots.push(c);
          }
      });
      return roots;
  };

  // --- Tab Logic ---
  const openTab = useCallback(async (promptIdOrObj?: string | Prompt) => {
      let promptId: string;
      let initialData: Partial<Prompt> | null = null;

      if (typeof promptIdOrObj === 'object') {
          promptId = promptIdOrObj.id;
          initialData = promptIdOrObj;
      } else if (typeof promptIdOrObj === 'string') {
          promptId = promptIdOrObj;
      } else {
          promptId = `new-${crypto.randomUUID()}`;
      }

      setTabs(prev => {
          if (prev.find(t => t.id === promptId)) return prev;
          return prev; 
      });
      
      let fullContent = "";
      let title = "Untitled Synapse";
      let originalId: string | null = null;
      let promptVariables = initialData?.variables || [];
      let promptVersions = initialData?.versions || [];

      if (promptId.startsWith('new-') || promptId.startsWith('gen-')) {
           fullContent = initialData?.content || "";
           title = initialData?.title || "Untitled Synapse";
      } else {
           originalId = promptId;
           if (initialData && initialData.content) {
               fullContent = initialData.content;
               title = initialData.title || title;
            } else {
               const dbPrompt = await db.prompts.get(promptId);
               fullContent = dbPrompt?.content || "";
               title = dbPrompt?.title || "Untitled Synapse";
               promptVariables = dbPrompt?.variables || [];
               promptVersions = dbPrompt?.versions || [];
           }
      }

      const newTab: EditorTab = {
          id: promptId,
          title: title,
          content: fullContent,
          variables: syncPromptVariables(fullContent, promptVariables),
          versions: promptVersions,
          isDirty: false,
          originalPromptId: originalId,
          isAutoNaming: false,
          hasManuallyRenamed: false
      };
      
      setTabs(prev => {
          const exists = prev.find(t => t.id === promptId);
          if (exists) {
            setActiveTabId(exists.id);
            return prev;
          }
          return [...prev, newTab];
      });

      setActiveTabId(promptId);
      setView('editor'); 
      soundEngine.play('snap');
  }, [tabs]);

  const closeTab = (e: React.MouseEvent, id: string) => {
      e.stopPropagation();
      tabsRef.current = tabsRef.current.filter(tab => tab.id !== id);
      runControllersRef.current[id]?.abort();
      delete runControllersRef.current[id];
      setTabs(prev => {
          const newTabs = prev.filter(t => t.id !== id);
          tabsRef.current = newTabs;
          if (activeTabId === id && newTabs.length > 0) {
              setActiveTabId(newTabs[newTabs.length - 1].id);
          } else if (newTabs.length === 0) {
              setActiveTabId(null);
          }
          return newTabs;
      });
      setTabRunStates(prev => {
          const nextState = { ...prev };
          delete nextState[id];
          return nextState;
      });
  };

  const updateActiveTabContent = (newContent: string) => {
      if (!activeTabId) return;
      setTabs(prev => prev.map(t => {
          if (t.id === activeTabId) {
              const isFirstEdit = !t.isDirty && t.content === "";
              const shouldRename = isFirstEdit && !t.hasManuallyRenamed && !t.isAutoNaming;
              const nextVariables = syncPromptVariables(newContent, t.variables ?? []);
              if (shouldRename && newContent.length > 10) {
                   loadLlmService().then(({ generateTitle }) => generateTitle(newContent)).then(smartTitle => {
                       setTabs(curr => curr.map(ut => ut.id === activeTabId ? { ...ut, title: smartTitle, isAutoNaming: false } : ut));
                   });
                   return { ...t, content: newContent, variables: nextVariables, isDirty: true, isAutoNaming: true };
              }
              return { ...t, content: newContent, variables: nextVariables, isDirty: true };
          }
          return t;
      }));
  };

  const updateActiveTabVariable = (name: string, patch: Partial<PromptVariable>) => {
      if (!activeTabId) return;
      setTabs(prev => prev.map(t => {
          if (t.id !== activeTabId) return t;
          const syncedVariables = syncPromptVariables(t.content, t.variables ?? []);
          return {
              ...t,
              isDirty: true,
              variables: syncedVariables.map(variable =>
                  variable.name === name ? { ...variable, ...patch } : variable
              )
          };
      }));
  };

  const updateActiveTabTitle = (newTitle: string) => {
      if (!activeTabId) return;
      setTabs(prev => prev.map(t => {
          if (t.id === activeTabId) {
              // Update in DB if it exists
              if (t.originalPromptId && !t.originalPromptId.startsWith('new-')) {
                  db.prompts.update(t.originalPromptId, { title: newTitle });
              }
              return { ...t, title: newTitle, hasManuallyRenamed: true, isDirty: true };
          }
          return t;
      }));
  };

  const handleRunActiveTab = async () => {
      if (!activeTabId) return;
      const tab = tabsRef.current.find(t => t.id === activeTabId);
      if (!tab) return;
      if (runControllersRef.current[tab.id] || tabRunStates[tab.id]?.isRunning) return;

      const controller = new AbortController();
      const runId = `run-${crypto.randomUUID()}`;
      const startedAt = Date.now();
      runControllersRef.current[tab.id] = controller;

      try {
          const { getSettings, runPromptInPlayground } = await loadLlmService();
          const [settings, resolvedPrompt] = await Promise.all([
              getSettings(),
              resolvePromptVariables({
                  content: tab.content,
                  variables: tab.variables
              })
          ]);

          if (!tabsRef.current.some(openTab => openTab.id === tab.id)) return;

          setTabRunStates(prev => ({
              ...prev,
              [tab.id]: startEditorRun(prev[tab.id], {
                  runId,
                  resolvedPrompt,
                  modelName: settings.modelName,
                  startedAt
              })
          }));

          const res = await runPromptInPlayground(
              resolvedPrompt,
              settings.temperature ?? 0.7,
              controller.signal
          );
          if (!res) throw new Error("No response from AI.");

          if (!tabsRef.current.some(openTab => openTab.id === tab.id)) return;

          setTabRunStates(prev => ({
              ...prev,
              [tab.id]: finishEditorRun(prev[tab.id], {
                  runId,
                  status: 'success',
                  output: res,
                  finishedAt: Date.now()
              })
          }));
          showToast("Execution Complete", "info");
      } catch (e: any) {
          if (!tabsRef.current.some(openTab => openTab.id === tab.id)) return;

          if (isAbortError(e)) {
              setTabRunStates(prev => ({
                  ...prev,
                  [tab.id]: finishEditorRun(prev[tab.id], {
                      runId,
                      status: 'cancelled',
                      finishedAt: Date.now()
                  })
              }));
              showToast("Execution Cancelled", "info");
              return;
          }

          setTabRunStates(prev => ({
              ...prev,
              [tab.id]: finishEditorRun(prev[tab.id], {
                  runId,
                  status: 'error',
                  error: e.message,
                  finishedAt: Date.now()
              })
          }));
          showToast("Execution Failed: " + e.message, "warning");
      } finally {
          if (runControllersRef.current[tab.id] === controller) {
              delete runControllersRef.current[tab.id];
          }
      }
  };

  const cancelActiveTabRun = () => {
      if (!activeTabId) return;
      runControllersRef.current[activeTabId]?.abort();
  };

  const clearActiveTabRunState = () => {
      if (!activeTabId) return;
      setTabRunStates(prev => {
          return {
              ...prev,
              [activeTabId]: clearEditorRunState(prev[activeTabId])
          };
      });
  };

  // --- COMMAND PALETTE ACTIONS ---
  const handleFormatActiveTab = async () => {
      if (!activeTabId) return;
      const tab = tabs.find(t => t.id === activeTabId);
      if(!tab) return;
      const { formatPrompt } = await loadLlmService();
      const formatted = await formatPrompt(tab.content);
      updateActiveTabContent(formatted);
      showToast("Auto-Formatted", "success");
  };

  const globalCommands: MuseAirCommand[] = [
      { id: 'cmd-run', label: 'Run Prompt', icon: <Play className="w-4 h-4"/>, action: handleRunActiveTab, shortcut: 'Cmd+Enter' },
      { id: 'cmd-save', label: 'Save Prompt', icon: <Save className="w-4 h-4"/>, action: saveActiveTab, shortcut: 'Cmd+S' },
      { id: 'cmd-format', label: 'Format Document', icon: <Sparkles className="w-4 h-4"/>, action: handleFormatActiveTab },
      { id: 'cmd-zen', label: 'Toggle Zen Mode', icon: <Maximize className="w-4 h-4"/>, action: () => setIsZenMode(!isZenMode) },
      { id: 'cmd-settings', label: 'Open Settings', icon: <Settings className="w-4 h-4"/>, action: () => setIsSettingsOpen(true) },
      { id: 'cmd-new', label: 'New Synapse', icon: <Plus className="w-4 h-4"/>, action: () => openTab() },
  ];

  // --- Import/Export ---
  const handleImport = () => fileInputRef.current?.click();
  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async (ev) => {
          try {
              const text = ev.target?.result as string;
              const data = JSON.parse(text);
              if (data.prompts) await db.prompts.bulkPut(data.prompts);
              if (data.snippets) await db.snippets.bulkPut(data.snippets);
              showToast("Library Imported", "success");
          } catch(err) { showToast("Import Failed", "warning"); }
      };
      reader.readAsText(file);
  };
  const handleExport = async () => {
      const allPrompts = await db.prompts.toArray();
      const allSnippets = await db.snippets.toArray();
      const blob = new Blob([JSON.stringify({ prompts: allPrompts, snippets: allSnippets }, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `aura-backup-${Date.now()}.json`;
      a.click();
  };

  const activeTab = tabs.find(t => t.id === activeTabId);

  return (
    <div className={`w-full h-full flex flex-col text-white font-sans ${bgStyle}`}>
      
      {/* 1. APP HEADER */}
      <div className="h-12 bg-[#0b0c15]/50 border-b border-white/5 flex items-center justify-between px-4 shrink-0 z-50 backdrop-blur-md">
         <div className="flex items-center gap-6">
             <div className="flex items-center gap-2 select-none group cursor-pointer" onClick={() => setView('editor')}>
                 <div className="w-5 h-5 bg-gradient-to-br from-neon-purple to-neon-blue rounded flex items-center justify-center shadow-[0_0_10px_rgba(176,38,255,0.4)] group-hover:scale-110 transition-transform">
                     <span className="text-[10px] font-bold">A</span>
                 </div>
                 <span className="font-bold tracking-widest text-xs opacity-80 group-hover:opacity-100 transition-opacity">AURA</span>
             </div>
             
             {/* 3-Way Segmented Control */}
             <div className="bg-black/40 p-1 rounded-lg border border-white/5 flex relative">
                 <div 
                    className={`absolute top-1 bottom-1 w-[calc(33.33%-4px)] bg-[#25252b] rounded-md shadow-sm transition-all duration-300 ease-out border border-white/10`}
                    style={{ left: view === 'vault' ? '4px' : view === 'editor' ? 'calc(33.33% + 2px)' : 'calc(66.66%)' }}
                 />
                 <button onClick={() => setView('vault')} className={`relative px-4 py-1 rounded-md text-[11px] font-bold transition-colors z-10 w-20 text-center ${view === 'vault' ? 'text-white' : 'text-gray-500 hover:text-gray-300'}`}>Library</button>
                 <button onClick={() => setView('editor')} className={`relative px-4 py-1 rounded-md text-[11px] font-bold transition-colors z-10 w-20 text-center ${view === 'editor' ? 'text-white' : 'text-gray-500 hover:text-gray-300'}`}>IDE</button>
                 <button onClick={() => setView('architect')} className={`relative px-4 py-1 rounded-md text-[11px] font-bold transition-colors z-10 w-20 text-center ${view === 'architect' ? 'text-white' : 'text-gray-500 hover:text-gray-300'}`}>Reactor</button>
             </div>
         </div>

         {/* Center: Open Tabs */}
         <div className={`flex-1 flex items-center justify-center gap-1 overflow-x-auto no-scrollbar px-4 transition-all duration-300 ${view === 'editor' ? 'opacity-100' : 'opacity-0 pointer-events-none scale-95'}`}>
             {tabs.map(tab => (
                 <div 
                    key={tab.id} 
                    onClick={() => setActiveTabId(tab.id)}
                    className={`
                        group relative flex items-center gap-2 px-4 py-1.5 rounded-t-lg text-[11px] cursor-pointer transition-all border-t-2
                        ${activeTabId === tab.id ? 'bg-[#1e1e24] border-neon-blue text-white' : 'bg-transparent border-transparent text-gray-500 hover:bg-white/5'}
                    `}
                    style={{ maxWidth: '180px' }}
                 >
                     <span className="truncate max-w-[120px] font-mono">{tab.title}</span>
                     {tab.isDirty && <div className="w-1.5 h-1.5 rounded-full bg-neon-purple animate-pulse"/>}
                     <button onClick={(e) => closeTab(e, tab.id)} className={`opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/20 ${activeTabId === tab.id ? 'opacity-100' : ''}`}><div className="w-2 h-2 text-gray-400">x</div></button>
                 </div>
             ))}
             <button onClick={() => openTab()} className="p-1.5 rounded hover:bg-white/10 text-gray-500 hover:text-white transition-colors" title="New Synapse"><Plus className="w-3 h-3"/></button>
         </div>

         {/* Right: Global Actions */}
         <div className="flex items-center gap-3">
             <button onClick={() => setIsAirOpen(true)} className="flex items-center gap-2 px-2 py-1 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 transition-colors text-[10px] text-gray-400 group">
                 <Command className="w-3 h-3"/> <span className="group-hover:text-white transition-colors">Cmd+K</span>
             </button>
         </div>
      </div>

      {/* 2. MAIN WORKSPACE */}
      <div className="flex-1 flex overflow-hidden relative">
          
          {/* MODE: LIBRARY (VAULT) */}
          {view === 'vault' && (
              <div className="w-full h-full bg-[#0b0c15]/50 backdrop-blur-xl animate-in fade-in zoom-in-95 duration-300">
                  <Suspense fallback={<WorkspaceFallback label="Library" />}>
                      <SynapseTree 
                          rootCategories={getCategoryTree()} 
                          prompts={promptsMetadata || []} 
                          onSelectPrompt={(p) => openTab(p)} 
                          onDeletePrompt={(id) => db.prompts.delete(id)}
                          onToggleFavorite={async (id) => {
                              const p = await db.prompts.get(id);
                              if (p) db.prompts.update(id, { isFavorite: !p.isFavorite });
                          }}
                          onImport={handleImport}
                          onExport={handleExport}
                          onOpenSettings={() => setIsSettingsOpen(true)}
                          onAddCategory={(name, parentId) => db.addCategory(name, parentId)}
                          onRenameCategory={(id, name) => db.renameCategory(id, name)}
                          onDeleteCategory={(id) => db.deleteCategory(id)}
                          onMovePrompt={(pid, cid) => db.prompts.update(pid, { categoryId: cid })}
                      />
                  </Suspense>
              </div>
          )}

          {/* MODE: IDE (EDITOR) */}
          {view === 'editor' && (
              <div className="w-full h-full flex animate-in fade-in duration-300">
                  <div className="flex-1 flex flex-col min-w-0 bg-[#1e1e24] relative z-10 shadow-2xl">
                      {activeTab ? (
                          <Suspense fallback={<WorkspaceFallback label="Editor" />}>
                              <PrismEditor 
                                  title={activeTab.title}
                                  content={activeTab.content} 
                                  onChange={updateActiveTabContent}
                                  onRename={updateActiveTabTitle}
                                  triggerHaptic={triggerHaptic}
                                  onAddToArsenal={(text) => db.snippets.add({ id: Date.now().toString(), category: 'custom', title: 'New Snippet', description: '', content: text, targetBlock: 'context', tags: [], isFavorite: false })}
                                  onImport={handleImport}
                                  onExport={handleExport}
                                  variables={activeTab.variables || []}
                                  versions={activeTab.versions || []}
                                  onUpdateVariable={updateActiveTabVariable}
                                  onRun={handleRunActiveTab}
                                  onCancelRun={cancelActiveTabRun}
                                  onSave={saveActiveTab}
                                  onClearRunState={clearActiveTabRunState}
                                  onNotify={showToast}
                                  isZenMode={isZenMode}
                                  onToggleZen={() => setIsZenMode(!isZenMode)}
                                  runState={tabRunStates[activeTab.id] ?? { isRunning: false, status: 'idle', history: [] }}
                              />
                          </Suspense>
                      ) : (
                          <div className="flex-1 flex flex-col items-center justify-center text-gray-600 space-y-4 select-none">
                              <div className="w-24 h-24 rounded-3xl bg-white/5 flex items-center justify-center mb-4 animate-float border border-white/5"><Zap className="w-10 h-10 opacity-30"/></div>
                              <p className="font-mono text-xs opacity-50 tracking-widest uppercase">No Synapse Active</p>
                              <div className="flex gap-4">
                                <button onClick={() => setView('vault')} className="px-6 py-2 bg-white/5 hover:bg-white/10 rounded-full transition-all font-bold text-xs border border-white/5">Open Library</button>
                                <button onClick={() => openTab()} className="px-6 py-2 bg-neon-blue/10 text-neon-blue border border-neon-blue/30 rounded-full hover:bg-neon-blue/20 transition-all font-bold text-xs shadow-[0_0_20px_rgba(0,234,255,0.1)]">New Synapse</button>
                              </div>
                          </div>
                      )}
                  </div>

                  {/* Right Sidebar: Arsenal */}
                  <div className={`transition-all duration-300 ease-cubic border-l border-white/5 bg-[#0b0c15]/30 backdrop-blur-xl ${isZenMode ? '-mr-72 w-0 opacity-0 overflow-hidden' : 'w-72 opacity-100'}`}>
                      <Suspense fallback={<SidebarFallback label="Arsenal" />}>
                          <MuseArsenal 
                              snippets={snippets || []}
                              activeContext={activeTab?.content || ""}
                              onInject={(text) => {
                                  if (activeTabId) {
                                      const current = tabs.find(t => t.id === activeTabId)?.content || "";
                                      updateActiveTabContent(current + "\n" + text);
                                  }
                              }}
                              onAdd={(s) => db.snippets.add(s)}
                              onDelete={(id) => db.snippets.delete(id)}
                              onUpdate={(s) => db.snippets.put(s)}
                              onRenameCategory={(o, n) => db.renameSnippetCategory(o, n)}
                              onImport={handleImport}
                              onExport={handleExport}
                              onSetTheme={setBgStyle}
                          />
                      </Suspense>
                  </div>
              </div>
          )}

          {/* MODE: REACTOR (ARCHITECT) */}
          {view === 'architect' && (
              <div className="w-full h-full bg-[#1e1e24] animate-in fade-in zoom-in-95 duration-300">
                  <Suspense fallback={<WorkspaceFallback label="Reactor" />}>
                      <TheReactor 
                          onComplete={async (struct) => {
                              const { structureToMarkdown } = await loadLlmService();
                              const markdown = structureToMarkdown(struct);
                              const newId = `gen-${Date.now()}`;
                              openTab({ id: newId, title: "Reactor Output", content: markdown } as any);
                          }}
                          triggerHaptic={triggerHaptic}
                          onError={(msg) => showToast(msg, 'warning')}
                          snippets={snippets || []} 
                      />
                  </Suspense>
              </div>
          )}

      </div>

      {/* OVERLAYS */}
      {isAirOpen && (
          <Suspense fallback={null}>
              <MuseAir 
                  isOpen={isAirOpen} 
                  onClose={() => setIsAirOpen(false)} 
                  prompts={promptsMetadata || []}
                  commands={globalCommands}
              />
          </Suspense>
      )}

      {isSettingsOpen && (
          <Suspense fallback={null}>
              <SettingsModal 
                  isOpen={isSettingsOpen} 
                  onClose={() => setIsSettingsOpen(false)}
                  currentTheme={bgStyle}
                  onSetTheme={setBgStyle}
              />
          </Suspense>
      )}

      <input type="file" ref={fileInputRef} className="hidden" accept=".json" onChange={onFileChange} />
      
      {/* Toast Container */}
      <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 pointer-events-none">
          {toasts.map(t => (
              <div key={t.id} className={`pointer-events-auto px-4 py-3 rounded-xl border backdrop-blur-xl shadow-2xl animate-in slide-in-from-bottom-5 flex items-center gap-3 ${
                  t.type === 'success'
                    ? 'bg-[#0b0c15]/90 border-green-500/30 text-green-400'
                    : t.type === 'info'
                      ? 'bg-[#0b0c15]/90 border-neon-blue/30 text-neon-blue'
                      : 'bg-[#0b0c15]/90 border-red-500/30 text-red-400'
              }`}>
                  {t.type === 'success'
                    ? <div className="w-2 h-2 rounded-full bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.5)]"/>
                    : t.type === 'info'
                      ? <div className="w-2 h-2 rounded-full bg-neon-blue shadow-[0_0_10px_rgba(0,234,255,0.5)]"/>
                      : <div className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.5)]"/>}
                  <span className="text-xs font-bold font-mono">{t.message}</span>
              </div>
          ))}
      </div>

    </div>
  );
};

export default App;
