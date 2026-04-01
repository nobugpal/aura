
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Category, Prompt } from '../types';
import { Layers, Folder, Star, Search, Plus, Settings, Upload, Download, Trash, Eye, Zap, Tag, GitBranch, Clipboard, Grid, List } from './Icons';
import { Badge } from './GlassComponents';
import { soundEngine } from '../services/soundEngine';
import { resolveFolderNavLabel } from '../services/workspaceUtils';

const PROMPT_MIME_TYPE = "application/aura-prompt";

interface SynapseTreeProps {
    rootCategories: Category[];
    prompts: Prompt[];
    onSelectPrompt: (prompt: Prompt) => void;
    onDeletePrompt: (id: string) => void;
    onToggleFavorite: (id: string) => void;
    onImport: () => void;
    onExport: () => void;
    onOpenSettings: () => void;
    
    // Actions
    onAddCategory: (name: string, parentId: string | null) => void;
    onRenameCategory: (id: string, newName: string) => void;
    onDeleteCategory: (id: string) => void;
    onMovePrompt: (promptId: string, targetCategoryId: string | null) => void;
}

type NavType = 'smart' | 'folder' | 'tag';
type ViewType = 'grid' | 'list';

interface NavItem {
    id: string;
    type: NavType;
    label: string;
    icon?: React.ReactNode;
}

// --- CONTEXT MENU COMPONENT ---
const ContextMenu = ({ x, y, options, onClose }: { x: number, y: number, options: { label: string, icon?: React.ReactNode, onClick: () => void, color?: string }[], onClose: () => void }) => (
    <>
        <div className="fixed inset-0 z-[60]" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }}></div>
        <div 
            className="fixed z-[70] bg-[#25252b]/95 backdrop-blur-xl border border-white/10 rounded-xl shadow-[0_10px_40px_rgba(0,0,0,0.5)] p-1 min-w-[160px] animate-in zoom-in-95 origin-top-left flex flex-col gap-0.5"
            style={{ top: y, left: x }}
        >
            {options.map((opt, i) => (
                <button 
                    key={i} 
                    onClick={() => { opt.onClick(); onClose(); }} 
                    className={`w-full text-left px-3 py-2 text-xs rounded-lg flex items-center gap-2 transition-colors ${opt.color ? opt.color : 'text-gray-300 hover:bg-white/10 hover:text-white'}`}
                >
                    {opt.icon}
                    {opt.label}
                </button>
            ))}
        </div>
    </>
);

// --- RECURSIVE FOLDER NODE ---
interface FolderNodeProps {
    category: Category;
    selectedNavId: string;
    onSelect: (id: string) => void;
    onRename: (id: string, newName: string) => void;
    onDelete: (id: string) => void;
    onAddSubfolder: (parentId: string) => void;
    onMovePrompt: (promptId: string, targetCategoryId: string | null) => void;
    count: number;
    allCounts: Record<string, number>;
}

const FolderNode: React.FC<FolderNodeProps> = ({ category, selectedNavId, onSelect, onRename, onDelete, onAddSubfolder, onMovePrompt, count, allCounts }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const [isEditing, setIsEditing] = useState(false);
    const [editName, setEditName] = useState(category.name);
    const [dragOver, setDragOver] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const [contextMenu, setContextMenu] = useState<{x: number, y: number} | null>(null);

    const isSelected = selectedNavId === category.id;

    useEffect(() => {
        if (isEditing && inputRef.current) {
            inputRef.current.focus();
            inputRef.current.select();
        }
    }, [isEditing]);

    const handleConfirmRename = () => {
        if (editName.trim() && editName !== category.name) {
            onRename(category.id, editName.trim());
        }
        setIsEditing(false);
    };

    const handleContextMenu = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({ x: e.clientX, y: e.clientY });
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setDragOver(false);
        const promptId = e.dataTransfer.getData(PROMPT_MIME_TYPE);
        if (promptId) {
            onMovePrompt(promptId, category.id);
            soundEngine.play('snap');
        }
    };

    return (
        <div className="select-none">
            <div 
                className={`
                    group px-3 py-1.5 mx-2 rounded-lg flex items-center justify-between cursor-pointer select-none transition-all relative border border-transparent
                    ${isSelected ? 'bg-neon-blue/10 text-neon-blue' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'}
                    ${dragOver ? 'bg-neon-blue/20 ring-1 ring-neon-blue z-20' : ''}
                `}
                onClick={() => { onSelect(category.id); setIsExpanded(true); soundEngine.play('click'); }}
                onDoubleClick={(e) => { e.stopPropagation(); setIsEditing(true); }}
                onContextMenu={handleContextMenu}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
            >
                {/* Active Indicator Line */}
                {isSelected && <div className="absolute left-0 top-1/2 -translate-y-1/2 h-4 w-0.5 bg-neon-blue rounded-r-full shadow-[0_0_8px_rgba(0,234,255,0.8)]"/>}

                <div className="flex items-center gap-2.5 overflow-hidden flex-1 min-w-0">
                    <div 
                        onClick={(e) => { e.stopPropagation(); setIsExpanded(!isExpanded); }}
                        className="w-4 h-4 flex items-center justify-center hover:bg-white/10 rounded flex-shrink-0"
                    >
                         <span className={`text-[9px] transform transition-transform ${isExpanded ? 'rotate-90' : 'rotate-0'}`}>▶</span>
                    </div>

                    <Folder className={`w-4 h-4 flex-shrink-0 ${isSelected ? 'text-neon-blue' : 'text-gray-500 group-hover:text-gray-400'}`}/>
                    
                    {isEditing ? (
                        <input
                            ref={inputRef}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            onBlur={handleConfirmRename}
                            onKeyDown={(e) => e.key === 'Enter' && handleConfirmRename()}
                            onClick={(e) => e.stopPropagation()}
                            className="bg-white text-black text-[13px] px-1 py-0.5 rounded w-full outline-none border border-neon-blue h-5 min-w-0"
                        />
                    ) : (
                        <span className="text-[13px] font-medium truncate">{category.name}</span>
                    )}
                </div>
                {count > 0 && !isEditing && (
                    <span className={`text-[10px] font-bold px-1.5 rounded-full ${isSelected ? 'bg-neon-blue/20 text-neon-blue' : 'text-gray-500 bg-gray-800'}`}>
                        {count}
                    </span>
                )}
            </div>

            {contextMenu && (
                <ContextMenu 
                    x={contextMenu.x} 
                    y={contextMenu.y} 
                    onClose={() => setContextMenu(null)}
                    options={[
                        { label: "New Subfolder", icon: <Plus className="w-3 h-3"/>, onClick: () => onAddSubfolder(category.id) },
                        { label: "Rename", icon: <Tag className="w-3 h-3"/>, onClick: () => setIsEditing(true) },
                        { label: "Delete", icon: <Trash className="w-3 h-3"/>, onClick: () => onDelete(category.id), color: "text-red-400 hover:bg-red-500/10" }
                    ]}
                />
            )}

            {isExpanded && category.children.length > 0 && (
                <div className="ml-4 border-l border-white/5 pl-1">
                    {category.children.map(child => (
                        <FolderNode 
                            key={child.id} 
                            category={child} 
                            selectedNavId={selectedNavId} 
                            onSelect={onSelect}
                            onRename={onRename}
                            onDelete={onDelete}
                            onAddSubfolder={onAddSubfolder}
                            onMovePrompt={onMovePrompt}
                            count={allCounts[child.id] || 0}
                            allCounts={allCounts}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

// --- PROMPT CARD COMPONENT (Grid/List) ---
interface PromptCardProps {
    prompt: Prompt;
    viewMode: ViewType;
    onSelect: () => void;
    onFav: () => void;
    onDelete: () => void;
    onCopy: () => void;
}

const PromptCard: React.FC<PromptCardProps> = ({ prompt, viewMode, onSelect, onFav, onDelete, onCopy }) => {
    const [contextMenu, setContextMenu] = useState<{x: number, y: number} | null>(null);

    const handleContextMenu = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        setContextMenu({ x: e.clientX, y: e.clientY });
    };

    const displayName = prompt.title && prompt.title.trim().length > 0 ? prompt.title : "Untitled Synapse";

    if (viewMode === 'list') {
        return (
            <>
                <div 
                    draggable
                    onDragStart={(e) => { e.dataTransfer.setData(PROMPT_MIME_TYPE, prompt.id); }}
                    onDoubleClick={onSelect}
                    onContextMenu={handleContextMenu}
                    className="group flex items-center gap-4 p-3 rounded-lg border border-transparent hover:bg-white/5 hover:border-white/5 transition-all cursor-pointer"
                >
                    <div className="w-8 h-8 rounded flex items-center justify-center bg-gray-800 text-gray-500 group-hover:bg-neon-purple/20 group-hover:text-neon-purple transition-colors shrink-0">
                        <Zap className="w-4 h-4"/>
                    </div>
                    <div className="flex-1 min-w-0">
                         <div className="font-bold text-sm text-gray-200 truncate">{displayName}</div>
                         <div className="text-xs text-gray-500 truncate flex items-center gap-2">
                            <span>{new Date(prompt.updatedAt).toLocaleDateString()}</span>
                            {prompt.tags.length > 0 && <span className="w-1 h-1 rounded-full bg-gray-600"/>}
                            {prompt.tags.map(t => <span key={t} className="bg-white/5 px-1.5 rounded-full text-[9px]">{t}</span>)}
                         </div>
                    </div>
                    <div className="flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={(e) => {e.stopPropagation(); onFav();}} className={`p-1.5 rounded hover:bg-white/10 ${prompt.isFavorite ? 'text-yellow-500' : 'text-gray-500'}`}><Star className="w-3.5 h-3.5 fill-current"/></button>
                    </div>
                </div>
                 {contextMenu && (
                    <ContextMenu 
                        x={contextMenu.x} 
                        y={contextMenu.y} 
                        onClose={() => setContextMenu(null)}
                        options={[
                            { label: "Open", icon: <Zap className="w-3 h-3"/>, onClick: onSelect },
                            { label: "Copy Content", icon: <Clipboard className="w-3 h-3"/>, onClick: onCopy },
                            { label: prompt.isFavorite ? "Unfavorite" : "Favorite", icon: <Star className="w-3 h-3"/>, onClick: onFav },
                            { label: "Delete", icon: <Trash className="w-3 h-3"/>, onClick: onDelete, color: "text-red-400 hover:bg-red-500/10" }
                        ]}
                    />
                )}
            </>
        );
    }

    return (
        <>
            <div 
                draggable
                onDragStart={(e) => { e.dataTransfer.setData(PROMPT_MIME_TYPE, prompt.id); }}
                onDoubleClick={onSelect}
                onContextMenu={handleContextMenu}
                className="group relative bg-[#25252b]/50 backdrop-blur-md border border-white/5 rounded-2xl p-0 hover:border-white/10 hover:shadow-[0_10px_30px_rgba(0,0,0,0.3)] transition-all duration-300 flex flex-col h-[200px] cursor-pointer overflow-hidden"
            >
                {/* Header */}
                <div className="p-4 pb-2 flex justify-between items-start shrink-0">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-gray-800 to-gray-900 flex items-center justify-center text-gray-500 group-hover:from-neon-purple/20 group-hover:to-blue-500/20 group-hover:text-neon-purple transition-all shadow-inner border border-white/5">
                        <Zap className="w-4 h-4"/>
                    </div>
                    {prompt.isFavorite && <Star className="w-4 h-4 text-yellow-500 fill-current animate-in zoom-in"/>}
                </div>

                {/* Content */}
                <div className="px-4 flex-1 min-w-0 flex flex-col">
                    <h3 className="text-sm font-bold text-gray-200 mb-1.5 truncate pr-2 leading-tight">{displayName}</h3>
                    <div className="text-[11px] text-gray-500 leading-relaxed line-clamp-4 font-mono opacity-70 group-hover:opacity-100 transition-opacity">
                        {prompt.content || <span className="italic text-gray-700">Empty synapse...</span>}
                    </div>
                </div>

                {/* Footer (Tags) */}
                <div className="mt-auto p-3 flex items-center gap-1.5 overflow-hidden">
                    {prompt.tags.slice(0, 3).map(tag => (
                        <span key={tag} className="text-[9px] font-bold text-gray-500 bg-white/5 px-2 py-0.5 rounded-full border border-white/5 truncate max-w-[60px]">{tag}</span>
                    ))}
                    {prompt.tags.length > 3 && <span className="text-[9px] text-gray-600">+</span>}
                </div>

                {/* Hover Overlay Actions */}
                <div className="absolute top-3 right-3 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-all duration-200 translate-x-2 group-hover:translate-x-0">
                    <button onClick={(e) => { e.stopPropagation(); onCopy(); }} className="w-7 h-7 rounded-lg bg-[#1e1e24] border border-white/10 flex items-center justify-center text-gray-400 hover:text-white hover:border-white/30 shadow-lg" title="Copy"><Clipboard className="w-3.5 h-3.5"/></button>
                    <button onClick={(e) => { e.stopPropagation(); onFav(); }} className={`w-7 h-7 rounded-lg bg-[#1e1e24] border border-white/10 flex items-center justify-center hover:border-white/30 shadow-lg ${prompt.isFavorite ? 'text-yellow-500' : 'text-gray-400 hover:text-yellow-400'}`} title="Favorite"><Star className="w-3.5 h-3.5"/></button>
                    <button onClick={(e) => { e.stopPropagation(); onDelete(); }} className="w-7 h-7 rounded-lg bg-[#1e1e24] border border-white/10 flex items-center justify-center text-gray-400 hover:text-red-400 hover:border-red-500/30 shadow-lg" title="Delete"><Trash className="w-3.5 h-3.5"/></button>
                </div>
            </div>
             {contextMenu && (
                <ContextMenu 
                    x={contextMenu.x} 
                    y={contextMenu.y} 
                    onClose={() => setContextMenu(null)}
                    options={[
                        { label: "Open", icon: <Zap className="w-3 h-3"/>, onClick: onSelect },
                        { label: "Copy Content", icon: <Clipboard className="w-3 h-3"/>, onClick: onCopy },
                        { label: prompt.isFavorite ? "Unfavorite" : "Favorite", icon: <Star className="w-3 h-3"/>, onClick: onFav },
                        { label: "Delete", icon: <Trash className="w-3 h-3"/>, onClick: onDelete, color: "text-red-400 hover:bg-red-500/10" }
                    ]}
                />
            )}
        </>
    );
};

// --- MAIN COMPONENT ---
export const SynapseTree: React.FC<SynapseTreeProps> = ({ 
    rootCategories, prompts, onSelectPrompt, onDeletePrompt, onToggleFavorite, 
    onImport, onExport, onOpenSettings, onAddCategory, onRenameCategory, onDeleteCategory, onMovePrompt
}) => {
    const [selectedNav, setSelectedNav] = useState<NavItem>({ id: 'all', type: 'smart', label: 'All Synapses' });
    const [searchQuery, setSearchQuery] = useState('');
    const [showSettings, setShowSettings] = useState(false);
    const [viewMode, setViewMode] = useState<ViewType>('grid');
    
    // Performance: Infinite Scroll State
    const [displayLimit, setDisplayLimit] = useState(50);
    const scrollContainerRef = useRef<HTMLDivElement>(null);

    // Helpers
    const findCategory = (cats: Category[], id: string): Category | null => {
        for (const c of cats) {
            if (c.id === id) return c;
            const found = findCategory(c.children, id);
            if (found) return found;
        }
        return null;
    };

    const getAllChildIds = (rootCats: Category[], catId: string): string[] => {
        const ids = [catId];
        const cat = findCategory(rootCats, catId);
        if (cat) {
            cat.children.forEach(c => ids.push(...getAllChildIds(rootCats, c.id)));
        }
        return ids;
    };

    const dynamicTags = useMemo(() => {
        const tagMap = new Map<string, number>();
        prompts.forEach(p => {
            p.tags.forEach(t => {
                tagMap.set(t, (tagMap.get(t) || 0) + 1);
            });
        });
        return Array.from(tagMap.entries()).sort((a,b) => b[1] - a[1]); 
    }, [prompts]);

    const categoryCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        const directCounts: Record<string, number> = {};
        prompts.forEach(p => {
            if (p.categoryId) directCounts[p.categoryId] = (directCounts[p.categoryId] || 0) + 1;
        });
        const traverse = (cats: Category[]) => {
            cats.forEach(c => {
                traverse(c.children);
                let sum = directCounts[c.id] || 0;
                c.children.forEach(child => sum += counts[child.id] || 0);
                counts[c.id] = sum;
            });
        };
        traverse(rootCategories);
        return counts;
    }, [prompts, rootCategories]);

    const filteredPrompts = (() => {
        let list = prompts;
        if (selectedNav.type === 'smart') {
            if (selectedNav.id === 'favorites') list = list.filter(p => p.isFavorite);
            else if (selectedNav.id === 'recent') list = list.filter(p => p.updatedAt > (Date.now() - (7 * 24 * 60 * 60 * 1000)));
        } else if (selectedNav.type === 'folder') {
            if (selectedNav.id === 'uncategorized') list = list.filter(p => !p.categoryId);
            else {
                const allowedIds = getAllChildIds(rootCategories, selectedNav.id);
                list = list.filter(p => p.categoryId && allowedIds.includes(p.categoryId));
            }
        } else if (selectedNav.type === 'tag') {
             list = list.filter(p => p.tags.includes(selectedNav.label));
        }

        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            list = list.filter(p => p.title.toLowerCase().includes(q) || p.content.toLowerCase().includes(q) || p.tags.some(t => t.toLowerCase().includes(q)));
        }
        return list.sort((a, b) => b.updatedAt - a.updatedAt);
    })();

    // Reset pagination on navigation change
    useEffect(() => {
        setDisplayLimit(50);
        if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    }, [selectedNav, searchQuery]);

    const handleScroll = () => {
        if (!scrollContainerRef.current) return;
        const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
        if (scrollTop + clientHeight >= scrollHeight - 200) {
            setDisplayLimit(prev => Math.min(prev + 50, filteredPrompts.length));
        }
    };

    const handleInboxDrop = (e: React.DragEvent) => {
        e.preventDefault();
        const promptId = e.dataTransfer.getData(PROMPT_MIME_TYPE);
        if (promptId) {
            onMovePrompt(promptId, null);
            soundEngine.play('snap');
        }
    };

    const handleCopy = (content: string) => {
        navigator.clipboard.writeText(content);
        soundEngine.play('success');
    };

    // NAV ITEM COMPONENT (Internal)
    const NavRow: React.FC<{ item: NavItem, onClick: () => void, isActive: boolean, count: number, onDrop?: (e: React.DragEvent) => void }> = ({ item, onClick, isActive, count, onDrop }) => {
        const [dragOver, setDragOver] = useState(false);
        return (
            <div 
                onClick={onClick}
                onDragOver={(e) => { if(onDrop) { e.preventDefault(); setDragOver(true); } }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { if(onDrop) { setDragOver(false); onDrop(e); } }}
                className={`
                    px-3 py-1.5 mx-2 rounded-lg flex items-center justify-between cursor-pointer select-none transition-all group relative
                    ${isActive ? 'bg-neon-blue/10 text-neon-blue' : 'text-gray-400 hover:bg-white/5 hover:text-gray-200'}
                    ${dragOver ? 'bg-neon-blue/20 ring-1 ring-neon-blue z-20' : ''}
                `}
            >
                {/* Active Indicator */}
                {isActive && <div className="absolute left-0 top-1/2 -translate-y-1/2 h-4 w-0.5 bg-neon-blue rounded-r-full shadow-[0_0_8px_rgba(0,234,255,0.8)]"/>}

                <div className="flex items-center gap-2.5 overflow-hidden min-w-0">
                    <span className={`flex-shrink-0 ${isActive || dragOver ? 'text-neon-blue' : 'text-gray-500 group-hover:text-gray-400'}`}>
                        {item.icon}
                    </span>
                    <span className="text-[13px] font-medium truncate">{item.label}</span>
                </div>
                {count > 0 && (
                    <span className={`text-[10px] font-bold px-1.5 rounded-full ${isActive ? 'bg-neon-blue/20 text-neon-blue' : 'text-gray-500 bg-gray-800'}`}>
                        {count}
                    </span>
                )}
            </div>
        );
    };

    return (
        <div className="h-full w-full flex bg-transparent text-gray-200 overflow-hidden font-sans">
            {/* LEFT PANE: NAVIGATION */}
            <div className="w-64 flex flex-col h-full relative border-r border-white/5 bg-black/20">
                <div className="h-16 flex items-center px-5 shrink-0 bg-transparent">
                    <span className="text-sm font-bold tracking-wide text-white uppercase flex items-center gap-2 drop-shadow-sm">
                        <Layers className="w-4 h-4 text-neon-blue"/> Library
                    </span>
                </div>

                <div className="flex-1 overflow-y-auto no-scrollbar pb-4 space-y-6">
                    <div>
                        <div className="px-5 mb-1.5 text-[10px] font-bold text-gray-600 uppercase tracking-widest">Smart</div>
                        <NavRow item={{ id: 'all', type: 'smart', label: 'All Synapses', icon: <Layers className="w-4 h-4"/> }} onClick={() => setSelectedNav({id:'all', type:'smart', label:'All Synapses'})} isActive={selectedNav.id === 'all'} count={prompts.length}/>
                        <NavRow item={{ id: 'favorites', type: 'smart', label: 'Favorites', icon: <Star className="w-4 h-4"/> }} onClick={() => setSelectedNav({id:'favorites', type:'smart', label:'Favorites'})} isActive={selectedNav.id === 'favorites'} count={prompts.filter(p=>p.isFavorite).length}/>
                        <NavRow item={{ id: 'recent', type: 'smart', label: 'Recent', icon: <div className="w-4 h-4 flex items-center justify-center font-bold">🕒</div> }} onClick={() => setSelectedNav({id:'recent', type:'smart', label:'Recent'})} isActive={selectedNav.id === 'recent'} count={prompts.filter(p => p.updatedAt > (Date.now() - 604800000)).length}/>
                    </div>

                    <div>
                        <div className="px-5 mb-1.5 text-[10px] font-bold text-gray-600 uppercase tracking-widest flex items-center justify-between group">
                            <span>Folders</span>
                            <button onClick={() => onAddCategory("New Folder", null)} className="opacity-0 group-hover:opacity-100 hover:text-white transition-opacity"><Plus className="w-3 h-3"/></button>
                        </div>
                        <NavRow 
                            item={{ id: 'uncategorized', type: 'folder', label: 'Inbox', icon: <div className="w-4 h-4 flex items-center justify-center opacity-70">📥</div> }} 
                            onClick={() => setSelectedNav({id:'uncategorized', type:'folder', label:'Inbox'})} 
                            isActive={selectedNav.id === 'uncategorized'} 
                            count={prompts.filter(p => !p.categoryId).length}
                            onDrop={handleInboxDrop}
                        />
                        {rootCategories.map(cat => (
                            <FolderNode 
                                key={cat.id} 
                                category={cat} 
                                selectedNavId={selectedNav.id}
                                onSelect={(id) => setSelectedNav({ id, type: 'folder', label: resolveFolderNavLabel(rootCategories, id, cat.name) })}
                                onRename={onRenameCategory}
                                onDelete={onDeleteCategory}
                                onAddSubfolder={(parentId) => onAddCategory("New Subfolder", parentId)}
                                onMovePrompt={onMovePrompt}
                                count={categoryCounts[cat.id] || 0}
                                allCounts={categoryCounts}
                            />
                        ))}
                    </div>

                    {dynamicTags.length > 0 && (
                        <div>
                            <div className="px-5 mb-1.5 text-[10px] font-bold text-gray-600 uppercase tracking-widest">Tags</div>
                            {dynamicTags.map(([tag, count]) => (
                                <NavRow key={tag} item={{ id: `tag-${tag}`, type: 'tag', label: tag, icon: <div className="w-2 h-2 rounded-full bg-gray-500 ml-1"/> }} onClick={() => setSelectedNav({id:`tag-${tag}`, type:'tag', label:tag})} isActive={selectedNav.id === `tag-${tag}`} count={count}/>
                            ))}
                        </div>
                    )}
                </div>

                <div className="h-12 border-t border-white/5 flex items-center justify-between px-3 bg-black/40">
                    <div className="relative">
                        <button onClick={() => setShowSettings(!showSettings)} className="p-2 rounded-lg text-gray-500 hover:text-white hover:bg-white/5 transition-colors"><Settings className="w-4 h-4"/></button>
                        {showSettings && (
                            <div className="absolute bottom-10 left-0 w-48 bg-[#1e1e24] border border-white/10 rounded-xl shadow-2xl p-1 z-50 animate-in slide-in-from-bottom-2 flex flex-col gap-0.5">
                                <button onClick={onImport} className="w-full text-left px-3 py-2 text-xs text-gray-300 hover:bg-white/5 rounded flex items-center gap-2"><Upload className="w-3 h-3"/> Import Library</button>
                                <button onClick={onExport} className="w-full text-left px-3 py-2 text-xs text-gray-300 hover:bg-white/5 rounded flex items-center gap-2"><Download className="w-3 h-3"/> Export Library</button>
                                <div className="h-px bg-white/5 my-1"/>
                                <button onClick={() => { onOpenSettings(); setShowSettings(false); }} className="w-full text-left px-3 py-2 text-xs text-neon-purple hover:bg-neon-purple/10 rounded flex items-center gap-2 font-medium"><Zap className="w-3 h-3"/> Gateway Settings</button>
                            </div>
                        )}
                    </div>
                    <button onClick={() => { onAddCategory("New Folder", null); soundEngine.play('click'); }} className="p-2 rounded-lg text-gray-500 hover:text-white hover:bg-white/5" title="New Folder"><Plus className="w-4 h-4"/></button>
                </div>
            </div>

            {/* RIGHT PANE: CONTENT GRID */}
            <div className="flex-1 flex flex-col h-full overflow-hidden bg-transparent">
                {/* Content Header */}
                <div className="h-16 flex items-center justify-between px-8 border-b border-white/5 bg-white/5 backdrop-blur-md z-10 shrink-0">
                    <div className="flex items-center gap-3">
                        <h2 className="text-xl font-bold text-white tracking-tight">{selectedNav.label}</h2>
                        <span className="text-xs text-gray-500 bg-white/5 px-2 py-0.5 rounded-full">{filteredPrompts.length}</span>
                    </div>
                    <div className="flex items-center gap-4">
                        <div className="relative group">
                            <Search className="absolute left-3 top-2 w-4 h-4 text-gray-500 group-focus-within:text-neon-blue transition-colors"/>
                            <input 
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-64 bg-black/20 border border-white/10 rounded-full pl-10 pr-4 py-1.5 text-sm text-white focus:border-neon-blue/50 focus:bg-black/40 outline-none transition-all placeholder-gray-600"
                                placeholder="Search synapses..."
                            />
                        </div>
                        <div className="h-6 w-px bg-white/10"/>
                        <div className="flex bg-black/20 rounded-lg p-0.5 border border-white/5">
                            <button onClick={() => setViewMode('grid')} className={`p-1.5 rounded-md transition-all ${viewMode === 'grid' ? 'bg-white/10 text-white shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}><Grid className="w-4 h-4"/></button>
                            <button onClick={() => setViewMode('list')} className={`p-1.5 rounded-md transition-all ${viewMode === 'list' ? 'bg-white/10 text-white shadow-sm' : 'text-gray-500 hover:text-gray-300'}`}><List className="w-4 h-4"/></button>
                        </div>
                    </div>
                </div>

                {/* Content Grid */}
                <div 
                    ref={scrollContainerRef}
                    onScroll={handleScroll}
                    className="flex-1 overflow-y-auto p-8 custom-scrollbar"
                >
                    {filteredPrompts.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-gray-600 space-y-4 opacity-50">
                            <Layers className="w-16 h-16 opacity-20"/>
                            <p className="text-sm tracking-widest uppercase">No Synapses Found</p>
                        </div>
                    ) : (
                        <div className={viewMode === 'grid' ? "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6" : "flex flex-col gap-2"}>
                            {filteredPrompts.slice(0, displayLimit).map(prompt => (
                                <PromptCard 
                                    key={prompt.id} 
                                    prompt={prompt} 
                                    viewMode={viewMode}
                                    onSelect={() => onSelectPrompt(prompt)}
                                    onFav={() => onToggleFavorite(prompt.id)}
                                    onDelete={() => onDeletePrompt(prompt.id)}
                                    onCopy={() => handleCopy(prompt.content)}
                                />
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};
