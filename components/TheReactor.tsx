
import React, { useState, useRef, useEffect } from 'react';
import { PrismStructure, ArsenalSnippet, InterviewTurn, PredictiveChip } from '../types';
import { consultArchitect, compileArchitectResult } from '../services/llmService';
import { Sparkles, Zap, Box, Play, Target, Terminal, User, ArrowRight, RefreshCw } from './Icons';
import { soundEngine } from '../services/soundEngine';

interface TheReactorProps {
    onComplete: (structure: PrismStructure) => void;
    triggerHaptic: (pattern: number[]) => void;
    onError: (msg: string) => void; 
    snippets: ArsenalSnippet[];
}

// --- CHAT COMPONENTS ---

const ChatBubble = ({ turn }: { turn: InterviewTurn }) => {
    const isAI = turn.role === 'ai';
    return (
        <div className={`flex w-full mb-6 animate-slide-up ${isAI ? 'justify-start' : 'justify-end'}`}>
            <div className={`max-w-[80%] flex gap-4 ${isAI ? 'flex-row' : 'flex-row-reverse'}`}>
                {/* Avatar */}
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-1 shadow-lg ${isAI ? 'bg-gradient-to-br from-neon-purple to-neon-blue' : 'bg-gray-700'}`}>
                    {isAI ? <Sparkles className="w-4 h-4 text-white"/> : <User className="w-4 h-4 text-gray-300"/>}
                </div>
                
                {/* Message */}
                <div className={`flex flex-col gap-2 ${isAI ? 'items-start' : 'items-end'}`}>
                    <div className={`px-5 py-3 rounded-2xl text-sm leading-relaxed shadow-md ${isAI ? 'bg-[#25252b] text-gray-100 border border-white/5 rounded-tl-none' : 'bg-neon-blue/10 text-white border border-neon-blue/30 rounded-tr-none'}`}>
                        {turn.content}
                    </div>
                </div>
            </div>
        </div>
    );
};

const ChipContainer = ({ chips, onSelect }: { chips: PredictiveChip[], onSelect: (val: string) => void }) => {
    if (!chips || chips.length === 0) return null;
    return (
        <div className="flex flex-wrap gap-2 ml-12 animate-in fade-in slide-in-from-bottom-2 mb-6">
            {chips.map((chip, i) => (
                <button
                    key={chip.id}
                    onClick={() => onSelect(chip.value)}
                    className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-neon-blue/20 border border-white/10 hover:border-neon-blue/50 rounded-full text-xs font-bold transition-all transform hover:scale-105 active:scale-95 text-gray-300 hover:text-white group"
                    style={{ animationDelay: `${i * 50}ms` }}
                >
                    {chip.icon && <span className="opacity-70 group-hover:opacity-100">{chip.icon}</span>}
                    {chip.label}
                </button>
            ))}
        </div>
    );
};

export const TheReactor: React.FC<TheReactorProps> = ({ onComplete, triggerHaptic, onError, snippets }) => {
    const [input, setInput] = useState('');
    const [history, setHistory] = useState<InterviewTurn[]>([]);
    const [stage, setStage] = useState<'input' | 'consulting' | 'compiling'>('input');
    const [isThinking, setIsThinking] = useState(false);
    const [completeness, setCompleteness] = useState(0);
    
    const scrollRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    // Auto-scroll to bottom
    useEffect(() => {
        if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [history, isThinking]);

    // Focus input on stage change
    useEffect(() => {
        if (stage === 'consulting') {
            setTimeout(() => inputRef.current?.focus(), 100);
        }
    }, [stage]);

    // --- ENGINE LOGIC ---

    const processTurn = async (userContent: string) => {
        // 1. Add User Message
        const newHistory: InterviewTurn[] = [
            ...history,
            { id: Date.now().toString(), role: 'user', content: userContent }
        ];
        setHistory(newHistory);
        setStage('consulting');
        setIsThinking(true);
        setInput('');
        soundEngine.play('snap');

        try {
            // 2. Consult Architect (Gap Analysis)
            const analysis = await consultArchitect(newHistory);
            
            // Check if Architect signaled completion
            if (analysis.shouldCompile) {
                setIsThinking(false);
                setStage('compiling');
                soundEngine.play('snap');
                triggerHaptic([20, 30, 40]);
                
                const structure = await compileArchitectResult(newHistory);
                onComplete(structure);
                return;
            }

            setIsThinking(false);
            setCompleteness(analysis.completeness);

            // 3. Add AI Response
            const aiTurn: InterviewTurn = {
                id: (Date.now() + 1).toString(),
                role: 'ai',
                content: analysis.question,
                chips: analysis.chips
            };
            setHistory(h => [...h, aiTurn]);
            soundEngine.play('success');
            triggerHaptic([10]);

        } catch (e) {
            setIsThinking(false);
            onError("Consultant disconnected.");
        }
    };

    const handleInitialIgnite = () => {
        if (!input.trim()) return;
        processTurn(input);
    };

    const handleChipSelect = (value: string) => {
        processTurn(value);
    };

    const handleInputSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim()) return;
        processTurn(input);
    };

    const handleHyperJump = async () => {
        setStage('compiling');
        triggerHaptic([20, 30, 40]);
        soundEngine.play('snap');
        
        // Compile history into CO-STAR
        const structure = await compileArchitectResult(history);
        onComplete(structure);
    };

    // --- RENDER ---

    return (
        <div className="h-full w-full flex flex-col items-center justify-center relative overflow-hidden bg-[#0b0c15]">
            
            {/* Background Atmosphere */}
            <div className="absolute top-0 left-0 w-full h-full pointer-events-none z-0">
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[1000px] h-[1000px] bg-neon-purple/5 rounded-full blur-[150px] animate-pulse-slow"></div>
            </div>

            {/* HEADER (Always visible in Consulting mode) */}
            {stage !== 'input' && (
                <div className="absolute top-0 w-full h-16 bg-[#1e1e24]/80 backdrop-blur-md border-b border-white/5 flex items-center justify-between px-6 z-20 animate-slide-in">
                    <div className="flex items-center gap-3">
                        <div className="w-8 h-8 bg-gradient-to-br from-neon-purple to-neon-blue rounded-lg flex items-center justify-center shadow-lg">
                            <Sparkles className="w-4 h-4 text-white"/>
                        </div>
                        <div>
                            <h2 className="font-bold text-white text-sm">Architect Console</h2>
                            <div className="flex items-center gap-2">
                                <div className="h-1.5 w-20 bg-gray-700 rounded-full overflow-hidden">
                                    <div className="h-full bg-neon-green transition-all duration-500" style={{ width: `${completeness}%`, backgroundColor: completeness > 80 ? '#4ade80' : '#facc15' }}></div>
                                </div>
                                <span className="text-[10px] text-gray-500">{completeness}% Ready</span>
                            </div>
                        </div>
                    </div>
                    <button 
                        onClick={handleHyperJump}
                        className="flex items-center gap-2 px-4 py-2 bg-white text-black rounded-lg font-bold text-xs hover:scale-105 transition-transform shadow-[0_0_15px_rgba(255,255,255,0.3)]"
                    >
                        <Terminal className="w-3 h-3"/>
                        {stage === 'compiling' ? 'Compiling...' : 'Hyper-Jump to IDE'}
                    </button>
                </div>
            )}

            {/* STAGE 1: GRAVITY INPUT */}
            {stage === 'input' && (
                <div className="z-10 w-full max-w-2xl flex flex-col items-center justify-center p-8 animate-in fade-in zoom-in-95 duration-500">
                    <div className="w-20 h-20 mb-6 bg-gradient-to-br from-neon-purple to-neon-blue rounded-full flex items-center justify-center shadow-[0_0_60px_rgba(176,38,255,0.5)] animate-float">
                        <Zap className="w-10 h-10 text-white" />
                    </div>
                    <h1 className="text-4xl font-light text-white tracking-tight mb-2">The Architect</h1>
                    <p className="text-gray-500 text-sm mb-10">Tell me what you want to build. I'll handle the rest.</p>

                    <div className="w-full relative group">
                        <div className="absolute inset-0 bg-gradient-to-r from-neon-purple to-neon-blue rounded-2xl blur opacity-20 group-hover:opacity-40 transition-opacity"></div>
                        <div className="relative bg-[#131318] border border-white/10 rounded-2xl p-2 flex items-center gap-2 shadow-2xl">
                            <input 
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                onKeyDown={(e) => e.key === 'Enter' && handleInitialIgnite()}
                                className="flex-1 bg-transparent px-4 py-4 text-lg text-white placeholder-gray-600 outline-none font-sans"
                                placeholder="e.g. A python script to scrape Amazon prices..."
                                autoFocus
                            />
                            <button 
                                onClick={handleInitialIgnite}
                                className="p-4 bg-white/10 hover:bg-white text-white hover:text-black rounded-xl transition-all duration-300"
                            >
                                <ArrowRight className="w-5 h-5"/>
                            </button>
                        </div>
                    </div>
                    
                    <div className="mt-8 flex gap-4">
                        {["Python Script", "Blog Post", "React Component", "Email Sequence"].map(t => (
                            <button key={t} onClick={() => processTurn(t)} className="px-4 py-1.5 rounded-full border border-white/5 bg-white/5 text-gray-400 text-xs hover:bg-white/10 hover:text-white transition-colors">
                                {t}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* STAGE 2: SOCRATIC CHAT */}
            {(stage === 'consulting' || stage === 'compiling') && (
                <div className="flex-1 w-full max-w-3xl flex flex-col pt-20 pb-24 px-4 z-10 h-full">
                    <div ref={scrollRef} className="flex-1 overflow-y-auto custom-scrollbar pr-2 min-h-0">
                        {history.map((turn) => (
                            <div key={turn.id}>
                                <ChatBubble turn={turn} />
                                {turn.role === 'ai' && turn.chips && (
                                    <ChipContainer chips={turn.chips} onSelect={handleChipSelect} />
                                )}
                            </div>
                        ))}
                        {isThinking && (
                            <div className="flex gap-2 ml-14 mb-4">
                                <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                                <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                                <div className="w-2 h-2 bg-gray-500 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                            </div>
                        )}
                        {stage === 'compiling' && (
                             <div className="flex justify-center mt-10 animate-in fade-in">
                                 <div className="bg-neon-purple/20 border border-neon-purple/50 px-6 py-3 rounded-full flex items-center gap-3 text-neon-purple">
                                     <RefreshCw className="w-4 h-4 animate-spin"/>
                                     <span className="font-mono text-sm font-bold">Compiling Reality...</span>
                                 </div>
                             </div>
                        )}
                    </div>

                    {/* Chat Input Bar */}
                    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 w-full max-w-3xl px-4">
                        <form onSubmit={handleInputSubmit} className="relative">
                            <input 
                                ref={inputRef}
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                disabled={isThinking || stage === 'compiling'}
                                className="w-full bg-[#1e1e24]/90 backdrop-blur-xl border border-white/10 rounded-full pl-6 pr-14 py-4 text-white focus:border-neon-blue/50 focus:ring-1 focus:ring-neon-blue/20 outline-none shadow-2xl transition-all disabled:opacity-50"
                                placeholder={isThinking ? "Thinking..." : "Type your answer..."}
                            />
                            <button 
                                type="submit"
                                disabled={!input.trim() || isThinking || stage === 'compiling'}
                                className="absolute right-2 top-2 p-2 bg-neon-blue text-black rounded-full hover:scale-105 disabled:opacity-0 transition-all"
                            >
                                <ArrowRight className="w-5 h-5"/>
                            </button>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};
