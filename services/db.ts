
import Dexie, { Table } from 'dexie';
import { Prompt, ArsenalSnippet, Category, LLMProfile, RuntimeSettings } from '../types';
import { migrateLegacySettings, resolveActiveProfile } from './modelConfigService';

class AuraDatabase extends Dexie {
    prompts!: Table<Prompt>;
    snippets!: Table<ArsenalSnippet>;
    categories!: Table<Category>;
    settings!: Table<RuntimeSettings>;
    modelProfiles!: Table<LLMProfile>;

    constructor() {
        super('AuraVault');
        // Fix: Cast this to any to resolve TS error "Property 'version' does not exist on type 'AuraDatabase'"
        (this as any).version(1).stores({
            prompts: '++id, categoryId, updatedAt, isFavorite, tags',
            snippets: '++id, category, isFavorite',
            categories: '++id, parentId',
            settings: 'id'
        });
        (this as any).version(2).stores({
            prompts: '++id, categoryId, updatedAt, isFavorite, tags',
            snippets: '++id, category, isFavorite',
            categories: '++id, parentId',
            settings: 'id',
            modelProfiles: 'id, provider, updatedAt'
        }).upgrade(async (tx: any) => {
            const settingsTable = tx.table('settings');
            const profilesTable = tx.table('modelProfiles');
            const existingProfiles = await profilesTable.toArray();

            if (existingProfiles.length > 0) {
                const runtime = await settingsTable.get('global');
                if (!runtime?.activeProfileId) {
                    const activeProfile = resolveActiveProfile(existingProfiles, runtime);
                    await settingsTable.put({ id: 'global', activeProfileId: activeProfile.id });
                }
                return;
            }

            const legacySettings = await settingsTable.get('global');
            const migrated = migrateLegacySettings(legacySettings, Date.now());
            await profilesTable.bulkPut(migrated.profiles);
            await settingsTable.put(migrated.runtimeSettings);
        });
    }

    // Atomic Transaction for Renaming Categories in Arsenal
    async renameSnippetCategory(oldName: string, newName: string) {
        return (this as any).transaction('rw', this.snippets, async () => {
            const items = await this.snippets.where('category').equals(oldName).toArray();
            if (items.length === 0) return;
            
            const updates = items.map(item => ({
                key: item.id,
                changes: { category: newName as any }
            }));

            await Promise.all(updates.map(u => this.snippets.update(u.key, u.changes)));
        });
    }

    // --- PROMPT CATEGORY MANAGEMENT (Synapse Tree) ---

    async addCategory(name: string, parentId: string | null = null) {
        const newCat: Category = {
            id: crypto.randomUUID(),
            name,
            parentId,
            children: [] // Not stored in DB, strictly structured runtime
        };
        await this.categories.add(newCat);
        return newCat.id;
    }

    async renameCategory(id: string, newName: string) {
        await (this.categories as any).update(id, { name: newName });
    }

    async deleteCategory(id: string) {
        // Recursive delete logic would be ideal, but for now we enforce:
        // 1. Unlink all prompts in this category (move to Inbox)
        // 2. Delete the category
        // Note: Subcategories will become orphaned in UI if not handled, 
        // strictly we should delete subcategories too.
        return (this as any).transaction('rw', this.categories, this.prompts, async () => {
             // Move prompts to Uncategorized (null)
             const prompts = await this.prompts.where('categoryId').equals(id).toArray();
             await Promise.all(prompts.map(p => this.prompts.update(p.id, { categoryId: null as any })));
             
             // Delete category
             await this.categories.delete(id);
             
             // Handle children? 
             // Simple strategy: Move children to parent of deleted node or root
             // Let's Move children to parent of deleted node or root
             const children = await this.categories.where('parentId').equals(id).toArray();
             await Promise.all(children.map(c => (this.categories as any).update(c.id, { parentId: null })));
        });
    }
}

export const db = new AuraDatabase();

// Seed initial data if empty
export const seedDatabase = async () => {
    const count = await db.prompts.count();
    if (count === 0) {
        // Seed Categories
        const codingId = 'coding';
        const creativeId = 'creative';
        
        await db.categories.bulkAdd([
             { id: codingId, name: 'Coding', parentId: null, children: [] },
             { id: 'python', name: 'Python', parentId: codingId, children: [] },
             { id: creativeId, name: 'Creative', parentId: null, children: [] },
             { id: 'writing', name: 'Writing', parentId: creativeId, children: [] },
             { id: 'business', name: 'Business', parentId: null, children: [] },
        ]);

        // Seed Snippets
        await db.snippets.bulkAdd([
            { id: 'p1', category: 'persona', title: 'Python Architect', description: '', content: 'You are a Senior Python Architect. Code must be PEP8 compliant.', targetBlock: 'context', tags: ['python', 'code'], isFavorite: true },
            { id: 's1', category: 'skill', title: 'CoT Reasoning', description: '', content: 'Let\'s think step by step to ensure logical consistency.', targetBlock: 'magic', tags: ['logic'], isFavorite: false },
        ]);

        // Seed Comprehensive Tutorial Prompt
        await db.prompts.add({
            id: 'welcome-aura',
            categoryId: creativeId,
            title: 'Welcome to AURA',
            content: `# Context
You are currently using AURA (Augmented Universal Reasoning Architect), a State-of-the-Art Prompt IDE. 
AURA is designed for power users who need to architect, optimize, and manage complex LLM prompts.

# Task
Familiarize yourself with the core capabilities of the system.

## 1. The Prism Editor
- **Syntax Highlighting**: Headers like \`# Context\`, \`# Task\` are auto-colored.
- **Auto-Formatting**: Click the "Format" button to clean up your prompt.
- **Ghost Augmented**: The AI passively scans your text. If it detects a Persona or Output Format missing, a "Ghost Chip" will appear. Click it to inject.

## 2. Variables & Magic
- **Dynamic Variables**: Right-click anywhere and select **Var**.
- **System Presets**: 
  - \`{{date}}\`: Inserts current date.
  - \`{{time}}\`: Inserts current time.
  - \`{{clipboard}}\`: Auto-pastes your system clipboard content when running via MuseAir.
- **Refinement**: Select any text -> Right Click -> **Refine with AI**.

## 3. The Arsenal (Library)
- **Drag & Drop**: Drag text from the editor into the Arsenal sidebar to save it as a snippet.
- **Injection**: Double-click any snippet to inject it into your editor.
- **Renaming**: Select a snippet and press **F2** to rename it.

## 4. Muse Air (Quick Runner)
- Press **Cmd+K** (or Ctrl+K) to open the Command Palette.
- Search for any prompt.
- Select a prompt to "Fill & Run". You can fill variables and execute against your configured model immediately.

## 5. Model Center
- Click the **Gear Icon** in the sidebar.
- Create multiple runtime profiles for Gemini, OpenAI, Anthropic, or Ollama.
- Set one profile as the global default and use **Test Connection** to verify it.

# Style
Professional, Technical, Concise.`,
            tags: ['tutorial'],
            createdAt: Date.now(),
            updatedAt: Date.now(),
            versions: [],
            isFavorite: true
        });

    }

    const profileCount = await db.modelProfiles.count();
    const runtimeSettings = await db.settings.get('global');
    if (profileCount === 0 || !runtimeSettings?.activeProfileId) {
        const migrated = migrateLegacySettings(runtimeSettings, Date.now());
        await db.modelProfiles.bulkPut(migrated.profiles);
        await db.settings.put(migrated.runtimeSettings);
    }
};
