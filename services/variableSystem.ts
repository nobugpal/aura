import { PromptVariable } from '../types';

const SYSTEM_VARIABLE_NAMES = new Set(['clipboard', 'date', 'time']);

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const normalizeVariableName = (name: string) => name.trim();

const buildPromptVariable = (name: string, existing?: PromptVariable): PromptVariable => {
  const variable: PromptVariable = {
    name,
    defaultValue: existing?.defaultValue ?? '',
    type: existing?.type ?? 'text',
    source: SYSTEM_VARIABLE_NAMES.has(name.toLowerCase()) ? 'system' : 'detected',
  };

  if (existing?.label) variable.label = existing.label;
  if (existing?.placeholder) variable.placeholder = existing.placeholder;
  if (existing?.description) variable.description = existing.description;

  return variable;
};

export const extractTemplateVariables = (content: string): string[] => {
  const seen = new Set<string>();
  const variables: string[] = [];

  for (const match of content.matchAll(/\{\{(.*?)\}\}/g)) {
    const name = normalizeVariableName(match[1] ?? '');
    if (!name || seen.has(name)) continue;
    seen.add(name);
    variables.push(name);
  }

  return variables;
};

export const syncPromptVariables = (
  content: string,
  existingVariables: PromptVariable[] = []
): PromptVariable[] => {
  const existingMap = new Map(
    existingVariables.map(variable => [normalizeVariableName(variable.name), variable] as const)
  );

  return extractTemplateVariables(content).map(name => buildPromptVariable(name, existingMap.get(name)));
};

export const buildVariableValueMap = (
  content: string,
  variables: PromptVariable[] = []
): Record<string, string> => {
  return syncPromptVariables(content, variables).reduce<Record<string, string>>((acc, variable) => {
    acc[variable.name] = variable.defaultValue ?? '';
    return acc;
  }, {});
};

interface ResolvePromptVariablesOptions {
  content: string;
  variables?: PromptVariable[];
  values?: Record<string, string>;
  clipboardText?: string;
  now?: Date;
}

const getSystemVariableValue = async (
  name: string,
  now: Date,
  clipboardText?: string
): Promise<string> => {
  switch (name.toLowerCase()) {
    case 'clipboard':
      if (clipboardText !== undefined) return clipboardText;
      if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
        try {
          return await navigator.clipboard.readText();
        } catch {
          return '';
        }
      }
      return '';
    case 'date':
      return now.toLocaleDateString();
    case 'time':
      return now.toLocaleTimeString();
    default:
      return '';
  }
};

export const resolvePromptVariables = async ({
  content,
  variables = [],
  values = {},
  clipboardText,
  now = new Date(),
}: ResolvePromptVariablesOptions): Promise<string> => {
  const variableMap = new Map(
    syncPromptVariables(content, variables).map(variable => [variable.name, variable] as const)
  );

  let resolved = content;

  for (const name of extractTemplateVariables(content)) {
    const hasExplicitValue = Object.prototype.hasOwnProperty.call(values, name);
    const replacement = SYSTEM_VARIABLE_NAMES.has(name.toLowerCase())
      ? await getSystemVariableValue(name, now, clipboardText)
      : hasExplicitValue
        ? values[name]
        : variableMap.get(name)?.defaultValue ?? '';

    resolved = resolved.replace(
      new RegExp(`\\{\\{\\s*${escapeRegExp(name)}\\s*\\}\\}`, 'g'),
      replacement ?? ''
    );
  }

  return resolved;
};
