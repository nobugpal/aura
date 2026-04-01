
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Prompt, PromptVariable } from '../types';
import { Search, Sparkles, Command, Box, Clipboard, Zap, Terminal, Play, Maximize, RefreshCw } from './Icons';
import { runPromptInPlayground } from '../services/llmService';
import { Badge } from './GlassComponents';
import { db } from '../services/db';
import { buildVariableValueMap, resolvePromptVariables, syncPromptVariables } from '../services/variableSystem';
import { getNextPaletteIndex } from '../services/editorWorkbench';

export interface MuseAirCommand {
    id: string;
    label: string;
    icon: React.ReactNode;
    action: () => void;
    shortcut?: string;
}

interface MuseAirProps {
    isOpen: boolean;
    onClose: () => void;
    prompts: Prompt[];
    // Commands injected from parent context
    commands?: MuseAirCommand[]; 
}

interface ExecutionResult {
    text: string;
    isLoading: boolean;
}

export const MuseAir: React.FC<MuseAirProps> = ({ isOpen, onClose, prompts, commands = [] }) => {
    const [query, setQuery] = useState('');
    const [selectedIndex, setSelectedIndex] = useState(0);
    const [mode, setMode] = useState<'search' | 'fill' | 'result'>('search');
    
    // Fill Mode State
    const [selectedPrompt, setSelectedPrompt] = useState<Prompt | null>(null);
    const [variables, setVariables] = useState<PromptVariable[]>([]);
    const [variableValues, setVariableValues] = useState<Record<string, string>>({});
    const [filledPreview, setFilledPreview] = useState('');
    
    // Result Mode State
    const [execResult, setExecResult] = useState<ExecutionResult>({ text: '', isLoading: false });

    const inputRef = useRef<HTMLInputElement>(null);
    const varInputRefs = useRef<(HTMLInputElement | null)[]>([]);

    // --- Search Logic ---
    const filteredItems = useMemo(() => {
        if (!query) return [...commands.slice(0, 5), ...prompts.slice(0, 5)];
        
        const lowerQ = query.toLowerCase();
        
        // 1. Commands (Match first)
        const matchedCommands = commands.filter(c => c.label.toLowerCase().includes(lowerQ));
        
        // 2. Prompts
        const matchedPrompts = prompts.filter(p => 
            p.title.toLowerCase().includes(lowerQ) || 
            p.tags.some(t => t.toLowerCase().includes(lowerQ))
        );

        return [...matchedCommands, ...matchedPrompts].slice(0, 15);
    }, [query, prompts, commands]);

    useEffect(() => {
        if (isOpen) {
            setQuery('');
            setSelectedIndex(0);
            setMode('search');
            setSelectedPrompt(null);
            setVariables([]);
            setVariableValues({});
            setFilledPreview('');
            setExecResult({ text: '', isLoading: false });
            setTimeout(() => inputRef.current?.focus(), 50);
        }
    }, [isOpen]);

    useEffect(() => {
        let isCancelled = false;

        if (mode !== 'fill' || !selectedPrompt) {
            setFilledPreview('');
            return () => {
                isCancelled = true;
            };
        }

        resolvePromptVariables({
            content: selectedPrompt.content,
            variables,
            values: variableValues,
        }).then(resolved => {
            if (isCancelled) return;
            setFilledPreview(resolved);
        }).catch(() => {
            if (isCancelled) return;
            setFilledPreview(selectedPrompt.content);
        });

        return () => {
            isCancelled = true;
        };
    }, [mode, selectedPrompt, variables, variableValues]);

    useEffect(() => {
        if (!isOpen) return;

        const handleWindowKeyDown = (event: KeyboardEvent) => {
            const isCmdOrCtrl = event.metaKey || event.ctrlKey;

            if (mode === 'fill' && isCmdOrCtrl && event.key === 'Enter') {
                event.preventDefault();
                handleRunWithVariables();
                return;
            }

            if (event.key !== 'Escape') return;

            if (mode === 'search') {
                onClose();
                return;
            }

            if (mode === 'result' && selectedPrompt) {
                setMode('fill');
                return;
            }

            setMode('search');
        };

        window.addEventListener('keydown', handleWindowKeyDown);
        return () => window.removeEventListener('keydown', handleWindowKeyDown);
    }, [isOpen, mode, onClose, selectedPrompt, variables, variableValues]);

    // --- Logic Handlers ---

    const handleSelection = async (item: Prompt | MuseAirCommand) => {
        // Check if Command
        if ('action' in item) {
            item.action();
            onClose();
            return;
        }

        // It's a Prompt
        const promptMeta = item as Prompt;

        let fullContent = promptMeta.content;
        let promptVariables = promptMeta.variables || [];
        if (!fullContent) {
             const dbPrompt = await db.prompts.get(promptMeta.id);
             fullContent = dbPrompt?.content || "";
             promptVariables = dbPrompt?.variables || [];
        }

        if (!fullContent) { onClose(); return; }

        const vars = syncPromptVariables(fullContent, promptVariables);
        const fullPrompt = { ...promptMeta, content: fullContent, variables: vars };
        setSelectedPrompt(fullPrompt);

        if (vars.some(variable => variable.source !== 'system')) {
            const firstEditableIndex = vars.findIndex(variable => variable.source !== 'system');
            setVariables(vars);
            setVariableValues(buildVariableValueMap(fullContent, vars));
            setMode('fill');
            setTimeout(() => varInputRefs.current[firstEditableIndex === -1 ? 0 : firstEditableIndex]?.focus(), 50);
        } else if (vars.length > 0) {
            const resolved = await resolvePromptVariables({
                content: fullContent,
                variables: vars,
            });
            navigator.clipboard.writeText(resolved);
            onClose();
        } else {
            navigator.clipboard.writeText(fullContent);
            onClose();
        }
    };

    const resolveValues = async () => {
        if (!selectedPrompt) return '';
        return resolvePromptVariables({
            content: selectedPrompt.content,
            variables,
            values: variableValues,
        });
    };

    const handleCopyFilled = async () => {
        const text = await resolveValues();
        navigator.clipboard.writeText(text);
        onClose();
    };

    const handleRunWithVariables = async () => {
        const filled = await resolveValues();
        setMode('result');
        setExecResult({ text: '', isLoading: true });
        try {
            const res = await runPromptInPlayground(filled);
            setExecResult({ text: res, isLoading: false });
        } catch (e) {
            setExecResult({ text: "Execution Failed. Check Gateway settings.", isLoading: false });
        }
    };

    // --- Renderers ---

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center font-sans">
            <div className="absolute inset-0 bg-black/40 backdrop-blur-sm transition-opacity" onClick={onClose} />
            <div className="relative w-[700px] h-[450px] bg-[#1e1e24]/90 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
                
                {mode === 'search' && (
                    <>
                        <div className="h-16 border-b border-white/10 flex items-center px-6 gap-4 shrink-0">
                            <Command className="w-5 h-5 text-neon-purple" />
                            <input
                                ref={inputRef}
                                value={query}
                                onChange={e => { setQuery(e.target.value); setSelectedIndex(0); }}
                                className="flex-1 bg-transparent text-xl text-white placeholder-gray-500 focus:outline-none font-sans"
                                placeholder="Type a command or search..."
                                onKeyDown={(e) => {
                                    if (e.key === 'ArrowDown') {
                                        e.preventDefault();
                                        setSelectedIndex(prev => getNextPaletteIndex(prev, 'next', filteredItems.length));
                                    }
                                    if (e.key === 'ArrowUp') {
                                        e.preventDefault();
                                        setSelectedIndex(prev => getNextPaletteIndex(prev, 'previous', filteredItems.length));
                                    }
                                    if (e.key === 'Enter') filteredItems[selectedIndex] && handleSelection(filteredItems[selectedIndex]);
                                }}
                            />
                            <div className="flex gap-2">
                                <Badge color="bg-white/5 text-gray-400">Run</Badge>
                                <Badge color="bg-white/5 text-gray-400">Format</Badge>
                            </div>
                        </div>
                        <div className="flex-1 overflow-y-auto py-2 custom-scrollbar">
                            {filteredItems.map((item, i) => {
                                const isCommand = 'action' in item;
                                return (
                                    <div key={isCommand ? item.id : (item as Prompt).id} onClick={() => handleSelection(item)} className={`px-4 py-3 mx-2 rounded-lg cursor-pointer flex items-center gap-3 transition-all duration-150 ${i === selectedIndex ? 'bg-neon-blue/10 text-white border-l-2 border-neon-blue' : 'text-gray-400 hover:bg-white/5 border-l-2 border-transparent'}`}>
                                        <div className={`w-8 h-8 rounded flex items-center justify-center shrink-0 ${i === selectedIndex ? 'text-neon-blue' : 'text-gray-500'}`}>
                                            {isCommand ? (item as MuseAirCommand).icon : ((item as Prompt).tags.includes('code') ? <Terminal className="w-4 h-4"/> : <Sparkles className="w-4 h-4"/>)}
                                        </div>
                                        <div className="flex-1 overflow-hidden flex justify-between items-center">
                                            <div>
                                                <div className="font-medium truncate text-sm">{isCommand ? (item as MuseAirCommand).label : (item as Prompt).title}</div>
                                                {!isCommand && <div className="text-[10px] opacity-60 truncate">{(item as Prompt).tags.join(', ')}</div>}
                                            </div>
                                            {isCommand && (item as MuseAirCommand).shortcut && <span className="text-[10px] bg-white/10 px-1.5 py-0.5 rounded text-gray-400 font-mono">{(item as MuseAirCommand).shortcut}</span>}
                                            {!isCommand && <span className="text-[10px] text-gray-600">Prompt</span>}
                                        </div>
                                    </div>
                                );
                            })}
                            {filteredItems.length === 0 && <div className="p-6 text-center text-gray-500 italic">No commands or synapses found...</div>}
                        </div>
                    </>
                )}

                {mode === 'fill' && selectedPrompt && (
                    <div className="flex flex-col h-full bg-[#1e1e24] relative">
                         <div className="h-14 border-b border-white/10 flex items-center px-6 justify-between bg-black/20">
                            <div className="flex items-center gap-2"><Box className="w-4 h-4 text-neon-blue"/><span className="font-bold text-gray-200">Configure</span></div>
                            <span className="text-xs text-gray-500">{selectedPrompt.title}</span>
                         </div>
                         <div className="flex-1 flex overflow-hidden">
                             <div className="w-1/2 p-6 space-y-6 overflow-y-auto border-r border-white/5">
                                 {variables.map((variable, i) => {
                                     const isSystemVariable = variable.source === 'system';
                                     return (
                                     <div key={variable.name} className="space-y-2">
                                         <label className={`text-xs font-bold uppercase tracking-wider block ml-1 ${isSystemVariable ? 'text-amber-300' : 'text-neon-blue'}`}>{variable.name}</label>
                                         <input 
                                            ref={el => { varInputRefs.current[i] = el; }}
                                            value={variableValues[variable.name] ?? ''}
                                            onChange={e => setVariableValues(prev => ({...prev, [variable.name]: e.target.value}))}
                                            className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white focus:border-neon-blue outline-none transition-all placeholder-gray-600"
                                            placeholder={isSystemVariable ? 'Auto-filled on Run...' : (variable.placeholder || 'Enter value...')}
                                            disabled={isSystemVariable}
                                         />
                                         {isSystemVariable ? (
                                            <p className="text-[10px] text-gray-500">Auto-resolved by system</p>
                                         ) : (
                                            <p className="text-[10px] text-gray-600">
                                                {(variable.defaultValue ?? '').trim() ? `Default: ${variable.defaultValue}` : 'Optional default can be edited in the editor strip.'}
                                            </p>
                                         )}
                                     </div>
                                 )})}
                             </div>
                             <div className="w-1/2 p-6 bg-black/20 font-mono text-xs text-gray-400 whitespace-pre-wrap overflow-y-auto custom-scrollbar">
                                 <div className="mb-3 text-[10px] uppercase tracking-[0.22em] text-gray-500">Live Preview</div>
                                 {filledPreview || selectedPrompt.content}
                             </div>
                         </div>
                         <div className="h-16 border-t border-white/10 flex items-center justify-end px-6 gap-3 bg-black/20">
                             <button onClick={() => setMode('search')} className="px-4 py-2 rounded-lg text-gray-400 hover:text-white text-xs">Back</button>
                             <button onClick={handleRunWithVariables} className="px-4 py-2 rounded-lg text-gray-300 hover:text-neon-purple border border-transparent hover:border-neon-purple/30 text-xs font-bold flex items-center gap-2"><Play className="w-3 h-3"/> Run (Cmd+Enter)</button>
                             <button onClick={handleCopyFilled} className="px-6 py-2 rounded-lg bg-neon-blue text-white hover:bg-neon-blue/80 text-xs font-bold flex items-center gap-2"><Clipboard className="w-3 h-3"/> Copy</button>
                         </div>
                    </div>
                )}

                {mode === 'result' && (
                    <div className="flex flex-col h-full bg-[#1e1e24]">
                         <div className="h-14 border-b border-white/10 flex items-center px-6 justify-between bg-black/20">
                            <div className="flex items-center gap-2"><Zap className="w-4 h-4 text-neon-purple"/><span className="font-bold text-gray-200">Result</span></div>
                         </div>
                         <div className="flex-1 p-6 font-mono text-sm text-gray-300 whitespace-pre-wrap overflow-y-auto bg-black/20 custom-scrollbar">
                             {execResult.isLoading ? <div className="flex items-center justify-center h-full text-neon-blue animate-pulse">Processing...</div> : execResult.text}
                         </div>
                         <div className="h-16 border-t border-white/10 flex items-center justify-end px-6 gap-3 bg-black/20">
                             <button onClick={() => setMode('fill')} className="px-4 py-2 rounded-lg text-gray-400 hover:text-white text-xs">Back</button>
                             <button onClick={onClose} className="px-4 py-2 rounded-lg text-gray-400 hover:text-white text-xs">Close</button>
                             <button onClick={() => { navigator.clipboard.writeText(execResult.text); onClose(); }} className="px-6 py-2 rounded-lg bg-neon-purple text-white hover:bg-neon-purple/80 text-xs font-bold flex items-center gap-2"><Clipboard className="w-3 h-3"/> Copy</button>
                         </div>
                    </div>
                )}
            </div>
        </div>
    );
};
