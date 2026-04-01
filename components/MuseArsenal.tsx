import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ArsenalSnippet, PrismStructure } from '../types';
import { Search, Folder, Tag, Eye, Trash, Plus, Settings, Upload, Download } from './Icons';
import { soundEngine } from '../services/soundEngine';
import { buildSnippetGroups } from '../services/arsenalOrganizer';

interface MuseArsenalProps {
    snippets: ArsenalSnippet[];
    activeContext?: string; 
    onInject: (content: string, targetBlock?: keyof PrismStructure) => void;
    onAdd: (snippet: ArsenalSnippet) => void;
    onDelete: (id: string) => void;
    onUpdate: (snippet: ArsenalSnippet) => void;
    onRenameCategory: (oldName: string, newName: string) => void;
    onImport: () => void;
    onExport: () => void;
    onSetTheme: (theme: string) => void;
}

export const MuseArsenal: React.FC<MuseArsenalProps> = ({ snippets, activeContext = '', onInject, onAdd, onDelete, onUpdate, onRenameCategory, onImport, onExport }) => {
    const [search, setSearch] = useState('');
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [editingId, setEditingId] = useState<string | null>(null); 
    const [editName, setEditName] = useState('');
    const [contextMenu, setContextMenu] = useState<{x: number, y: number, snippet: ArsenalSnippet} | null>(null);
    const inspectorRef = useRef<HTMLTextAreaElement>(null);

    const groups = useMemo(() => buildSnippetGroups(snippets, search, activeContext), [snippets, search, activeContext]);

    const selectedSnippet = useMemo(() => snippets.find(s => s.id === selectedId), [selectedId, snippets]);

    const handleInspectorChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
        if (selectedSnippet) {
            onUpdate({ ...selectedSnippet, content: e.target.value });
        }
    };

    const handleSnippetClick = (s: ArsenalSnippet) => {
        setSelectedId(s.id);
        soundEngine.play('click');
    };

    const handleSnippetDoubleClick = (s: ArsenalSnippet) => {
        setSelectedId(s.id);
        soundEngine.play('click');
        setTimeout(() => inspectorRef.current?.focus(), 50);
    };

    const handleContextMenu = (e: React.MouseEvent, s: ArsenalSnippet) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, snippet: s });
    };

    const confirmRename = () => {
        if (editingId && editName.trim()) {
            const s = snippets.find(i => i.id === editingId);
            if (s) onUpdate({ ...s, title: editName.trim() });
        }
        setEditingId(null);
    };

    return (
        <div className="flex flex-col h-full bg-[#13141f] border-l border-white/5 relative">
            {contextMenu && (
                <>
                    <div className="fixed inset-0 z-50" onClick={() => setContextMenu(null)}></div>
                    <div className="fixed z-[60] bg-[#25252b] border border-white/10 rounded-lg shadow-2xl p-1 w-40 animate-in zoom-in-95" style={{ top: contextMenu.y, left: contextMenu.x }}>
                        <button onClick={() => { setEditingId(contextMenu.snippet.id); setEditName(contextMenu.snippet.title); setContextMenu(null); }} className="w-full text-left px-3 py-2 text-xs text-gray-300 hover:bg-white/5 rounded flex items-center gap-2"><Tag className="w-3 h-3"/> Rename</button>
                        <button onClick={() => { onDelete(contextMenu.snippet.id); setContextMenu(null); soundEngine.play('error'); }} className="w-full text-left px-3 py-2 text-xs text-red-400 hover:bg-red-500/10 rounded flex items-center gap-2"><Trash className="w-3 h-3"/> Delete</button>
                    </div>
                </>
            )}

            <div className="p-3 shrink-0 border-b border-white/5">
                <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-gray-500"/>
                    <input 
                        className="w-full bg-black/40 border border-white/5 rounded-md pl-8 pr-2 py-1.5 text-[11px] outline-none focus:border-neon-blue/40"
                        placeholder="Search materials..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                    />
                </div>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar py-2">
                {groups.map(group => (
                    <div key={group.key} className="mb-4">
                        <div className={`px-4 py-1 text-[10px] font-bold uppercase tracking-widest flex items-center gap-2 ${group.tone === 'signal' ? 'text-neon-blue' : 'text-gray-600'}`}>
                            <Folder className="w-3 h-3"/> {group.label}
                            {group.tone === 'signal' && <span className="text-[9px] text-neon-blue/70 font-mono tracking-normal">Context Aware</span>}
                        </div>
                        <div className="mt-1">
                            {group.items.map(s => (
                                <div 
                                    key={s.id}
                                    onClick={() => handleSnippetClick(s)}
                                    onDoubleClick={() => handleSnippetDoubleClick(s)}
                                    onContextMenu={(e) => handleContextMenu(e, s)}
                                    className={`group px-4 py-1.5 flex items-center justify-between cursor-pointer transition-colors ${selectedId === s.id ? 'bg-neon-blue/10 text-white' : group.tone === 'signal' ? 'text-gray-300 hover:bg-neon-blue/5' : 'text-gray-400 hover:bg-white/5'}`}
                                >
                                    {editingId === s.id ? (
                                        <input 
                                            value={editName}
                                            onChange={(e) => setEditName(e.target.value)}
                                            onBlur={confirmRename}
                                            onKeyDown={(e) => e.key === 'Enter' && confirmRename()}
                                            autoFocus
                                            className="bg-white text-black px-1 rounded text-xs w-full outline-none"
                                        />
                                    ) : (
                                        <>
                                            <div className="flex items-center gap-2 min-w-0 flex-1">
                                                {group.tone === 'signal' && <span className="w-1.5 h-1.5 rounded-full bg-neon-blue shadow-[0_0_8px_rgba(0,234,255,0.8)] shrink-0" />}
                                                <span className="text-[11px] truncate flex-1">{s.title}</span>
                                            </div>
                                            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                                                <button onClick={(e) => { e.stopPropagation(); onDelete(s.id); soundEngine.play('error'); }} className="p-1 text-gray-500 hover:text-red-400"><Trash className="w-3 h-3"/></button>
                                            </div>
                                        </>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>

            {selectedSnippet && (
                <div className="h-48 bg-[#1e1e24] border-t border-white/10 flex flex-col animate-slide-up">
                    <div className="h-8 bg-black/20 flex items-center justify-between px-3 border-b border-white/5 shrink-0">
                        <span className="text-[10px] font-bold text-gray-500 flex items-center gap-1"><Eye className="w-3 h-3"/> Inspector</span>
                        <div className="flex gap-2">
                            <button onClick={() => onInject(selectedSnippet.content)} className="text-[10px] font-bold text-neon-blue hover:text-white transition-colors">Inject</button>
                            <button onClick={() => setSelectedId(null)} className="text-[10px] text-gray-600">Close</button>
                        </div>
                    </div>
                    <textarea 
                        ref={inspectorRef}
                        value={selectedSnippet.content}
                        onChange={handleInspectorChange}
                        className="flex-1 bg-transparent p-3 text-[11px] font-mono text-gray-400 focus:text-white outline-none resize-none custom-scrollbar"
                        placeholder="Snippet content... (Auto-saves)"
                    />
                    <div className="px-3 py-1 bg-black/10 border-t border-white/5 text-[9px] text-gray-600 flex justify-between">
                        <span>Double-click snippet to edit content</span>
                        <span>{selectedSnippet.content.length} characters</span>
                    </div>
                </div>
            )}

            <div className="h-10 border-t border-white/5 bg-black/20 flex items-center justify-between px-3 shrink-0">
                <div className="flex gap-2">
                    <button onClick={onImport} className="p-1.5 text-gray-500 hover:text-white"><Upload className="w-3.5 h-3.5"/></button>
                    <button onClick={onExport} className="p-1.5 text-gray-500 hover:text-white"><Download className="w-3.5 h-3.5"/></button>
                </div>
                <button 
                    onClick={() => onAdd({ id: Date.now().toString(), category: 'custom', title: 'New Material', description: '', content: '', targetBlock: 'context', tags: [], isFavorite: false })}
                    className="p-1.5 bg-neon-blue/10 text-neon-blue rounded hover:bg-neon-blue hover:text-black transition-all"
                >
                    <Plus className="w-4 h-4"/>
                </button>
            </div>
        </div>
    );
};
