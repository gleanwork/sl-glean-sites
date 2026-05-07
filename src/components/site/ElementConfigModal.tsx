import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useScrollLock } from '@/lib/utils/useScrollLock';
import type { DataType, DataTypeConfig, GleanAgentConfig, ElementResultData } from '@/lib/types/data-types';
import { DATA_TYPE_LABELS } from '@/lib/types/data-types';
import { DATA_TYPE_ICON_MAP } from '@/lib/utils/data-type-icons';
import { assemblePrompt } from '@/lib/glean/prompts';
import { parseVariableSegments, toTitleCase, getVariableColor, extractVariables } from '@/lib/utils/variables';
import { getModifierKey } from '@/lib/utils/platform';
import { searchAgents, getAgentSchema, getAgentById } from '@/lib/glean/api-client';
import { generateSingleElement, isElementBuilderAvailable } from '@/lib/glean/site-builder-prompt';
import { executeElementPreview } from '@/lib/glean/element-preview';
import { SINGLE_ELEMENT_EXAMPLES } from '@/lib/types/ai-builder';
import type { GleanAgent, AgentInputField } from '@/lib/glean/api-client';
import { useAuth } from '@/lib/auth/AuthContext';
import { getRenderer } from '@/components/elements/registry';
import DataTypeSelector from './DataTypeSelector';
import { X, ChevronDown, ChevronUp, Eye, Pencil, RotateCcw, AlertTriangle, Search, Bot, Info, ArrowRight, Hash, Sparkles, Loader2, Check, RefreshCw, ArrowLeft } from 'lucide-react';

const AI_DESIGNING_MESSAGES = [
  'Understanding your request...',
  'Choosing the best visualization...',
  'Crafting the element instruction...',
  'Analyzing your data needs...',
  'Fine-tuning the design...',
  'Almost ready...',
];

interface Props {
  existingDataType: DataType | null;
  title?: string;
  instruction: string;
  customExplanation?: string;
  customPromptOverride?: string;
  existingAgentConfig?: GleanAgentConfig;
  availableVariables?: string[];
  existingTypes?: string[];
  variableValues?: Record<string, string>;
  onSave: (updates: {
    title?: string;
    instruction: string;
    dataType: DataType;
    dataTypeConfig: DataTypeConfig;
    customExplanation?: string;
    customPromptOverride?: string;
    previewResult?: {
      data: ElementResultData;
      rawPrompt?: string;
      rawResponse?: string;
    };
  }) => void;
  onClose: () => void;
}

export default function ElementConfigModal({
  existingDataType,
  title: initialTitle,
  instruction: initialInstruction,
  customExplanation: initialExplanation,
  customPromptOverride: initialPromptOverride,
  existingAgentConfig,
  availableVariables = [],
  existingTypes = [],
  variableValues = {},
  onSave,
  onClose,
}: Props) {
  const { gleanToken } = useAuth();
  const isEditing = existingDataType !== null;
  const [title, setTitle] = useState(initialTitle || '');
  const [instruction, setInstruction] = useState(initialInstruction);
  const [dataType, setDataType] = useState<DataType>(existingDataType || 'free_text');
  const [showPromptPreview, setShowPromptPreview] = useState(false);
  const [customExplanation, setCustomExplanation] = useState(initialExplanation || '');

  // Prompt override state
  const [promptOverride, setPromptOverride] = useState<string | undefined>(initialPromptOverride);
  const [isEditingPrompt, setIsEditingPrompt] = useState(!!initialPromptOverride);
  const [showEditWarning, setShowEditWarning] = useState(false);

  // AI assist state
  type ElementCreateTab = 'ai' | 'manual';
  type AIPhase = 'idle' | 'designing' | 'preview';
  const showTabs = !isEditing && isElementBuilderAvailable();
  const [elementTab, setElementTab] = useState<ElementCreateTab>(showTabs ? 'ai' : 'manual');
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiPhase, setAiPhase] = useState<AIPhase>('idle');
  const [aiError, setAiError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<ElementResultData | null>(null);
  const [previewRaw, setPreviewRaw] = useState<{ prompt: string; response: string } | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const generationRef = useRef(0);
  const aiInputRef = useRef<HTMLTextAreaElement>(null);

  // Manual tab preview state
  const [manualPreviewData, setManualPreviewData] = useState<ElementResultData | null>(null);
  const [manualPreviewRaw, setManualPreviewRaw] = useState<{ prompt: string; response: string } | null>(null);
  const [manualPreviewLoading, setManualPreviewLoading] = useState(false);
  const [manualPreviewError, setManualPreviewError] = useState<string | null>(null);
  const [showManualPreview, setShowManualPreview] = useState(false);

  const [generatingMsgIdx, setGeneratingMsgIdx] = useState(0);

  useEffect(() => {
    if (aiPhase !== 'designing') {
      setGeneratingMsgIdx(0);
      return;
    }
    const interval = setInterval(() => {
      setGeneratingMsgIdx((prev) => (prev + 1) % AI_DESIGNING_MESSAGES.length);
    }, 3500);
    return () => clearInterval(interval);
  }, [aiPhase]);

  const aiLoading = aiPhase === 'designing';

  // Variable autocomplete state
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [showVarDropdown, setShowVarDropdown] = useState(false);
  const [varFilter, setVarFilter] = useState('');
  const [varDropdownIdx, setVarDropdownIdx] = useState(0);
  const [triggerPos, setTriggerPos] = useState<number | null>(null);

  // ─── Agent-specific state ────────────────────────────────────────────
  const [selectedAgent, setSelectedAgent] = useState<GleanAgent | null>(
    existingAgentConfig
      ? {
          id: existingAgentConfig.agentId,
          name: existingAgentConfig.agentName,
          description: existingAgentConfig.agentDescription,
          triggerType: existingAgentConfig.triggerType,
        }
      : null,
  );
  const [agentSearchQuery, setAgentSearchQuery] = useState('');
  const [agentSearchResults, setAgentSearchResults] = useState<GleanAgent[]>([]);
  const [agentSearchLoading, setAgentSearchLoading] = useState(false);
  const [showAgentIdInput, setShowAgentIdInput] = useState(false);
  const [manualAgentId, setManualAgentId] = useState('');
  const [manualAgentError, setManualAgentError] = useState('');
  const [manualAgentLoading, setManualAgentLoading] = useState(false);
  const [agentInputFields, setAgentInputFields] = useState<AgentInputField[]>(
    existingAgentConfig?.inputFields.map((f) => ({ name: f.name, type: 'string' })) || [],
  );
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(
    existingAgentConfig?.inputFields.reduce((acc, f) => ({ ...acc, [f.name]: f.value }), {} as Record<string, string>) || {},
  );
  const [chatQuery, setChatQuery] = useState(existingAgentConfig?.chatQuery || '');
  const agentSearchDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const agentSearchInputRef = useRef<HTMLInputElement>(null);

  // ─── Agent field variable autocomplete state ──────────────────────────
  const [fieldVarDropdownFor, setFieldVarDropdownFor] = useState<string | null>(null);
  const [fieldVarFilter, setFieldVarFilter] = useState('');
  const [fieldVarIdx, setFieldVarIdx] = useState(0);
  const [fieldTriggerPos, setFieldTriggerPos] = useState<number | null>(null);
  const fieldInputRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({});

  const isAgentType = dataType === 'glean_agent';

  const buildConfig = useCallback((type: DataType): DataTypeConfig => {
    if (type === 'glean_agent' && selectedAgent) {
      return {
        type: 'glean_agent',
        agentId: selectedAgent.id,
        agentName: selectedAgent.name,
        agentDescription: selectedAgent.description,
        triggerType: selectedAgent.triggerType,
        inputFields: agentInputFields
          .filter((f) => (fieldValues[f.name] || '').trim())
          .map((f) => ({
            name: f.name,
            value: fieldValues[f.name],
          })),
        chatQuery: chatQuery,
      } as GleanAgentConfig;
    }
    switch (type) {
      case 'table': return { type: 'table' };
      case 'bar_graph': return { type: 'bar_graph' };
      case 'pie_chart': return { type: 'pie_chart' };
      case 'line_graph': return { type: 'line_graph' };
      case 'numbered_list': return { type: 'numbered_list' };
      case 'bulleted_list': return { type: 'bulleted_list' };
      case 'tiled_list': return { type: 'tiled_list' };
      case 'document_list': return { type: 'document_list' };
      case 'ticket_list': return { type: 'ticket_list' };
      case 'activity_feed': return { type: 'activity_feed' };
      case 'people_grid': return { type: 'people_grid' };
      default: return { type: 'free_text' };
    }
  }, [selectedAgent, agentInputFields, fieldValues, chatQuery]);

  const canSave = useMemo(() => {
    if (isAgentType) {
      if (!selectedAgent) return false;
      if (selectedAgent.triggerType === 'input_form') {
        const requiredFields = agentInputFields.filter((f) => f.required);
        return requiredFields.every((f) => (fieldValues[f.name] || '').trim());
      }
      return chatQuery.trim().length > 0;
    }
    return instruction.trim().length > 0;
  }, [isAgentType, selectedAgent, agentInputFields, fieldValues, chatQuery, instruction]);

  const handleSave = useCallback(() => {
    if (!canSave) return;
    if (isAgentType) {
      onSave({
        title: title.trim() || selectedAgent?.name || undefined,
        instruction: chatQuery || `Agent: ${selectedAgent?.name || 'Unknown'}`,
        dataType,
        dataTypeConfig: buildConfig(dataType),
        customExplanation: undefined,
        customPromptOverride: undefined,
      });
    } else {
      onSave({
        title: title.trim() || undefined,
        instruction: instruction.trim(),
        dataType,
        dataTypeConfig: buildConfig(dataType),
        customExplanation: customExplanation || undefined,
        customPromptOverride: promptOverride,
      });
    }
  }, [canSave, isAgentType, onSave, title, selectedAgent?.name, chatQuery, dataType, instruction, customExplanation, promptOverride, buildConfig]);

  const handleAIGenerate = useCallback(async () => {
    if (!gleanToken || !aiPrompt.trim()) return;
    const genId = ++generationRef.current;
    setAiPhase('designing');
    setAiError(null);
    setPreviewData(null);
    setPreviewRaw(null);
    setDataLoading(false);

    try {
      // Phase 1: Design the element (picks data type, writes instruction)
      const result = await generateSingleElement(aiPrompt.trim(), existingTypes, gleanToken);
      if (generationRef.current !== genId) return;

      setTitle(result.title);
      const dt = result.dataType as DataType;
      setDataType(dt);
      setInstruction(result.instruction);
      if (result.customExplanation) setCustomExplanation(result.customExplanation);

      // Immediately show preview with the design result
      setAiPhase('preview');
      setDataLoading(true);

      // Phase 2: Fetch actual data in the background
      try {
        const config = buildConfig(dt);
        const preview = await executeElementPreview({
          instruction: result.instruction,
          dataType: dt,
          dataTypeConfig: config,
          customExplanation: result.customExplanation,
          token: gleanToken,
          variableValues,
        });
        if (generationRef.current !== genId) return;
        setPreviewData(preview.data);
        setPreviewRaw({ prompt: preview.rawPrompt, response: preview.rawResponse });
        if (preview.error) setAiError(preview.error);
      } catch (err) {
        if (generationRef.current !== genId) return;
        setAiError(err instanceof Error ? err.message : 'Failed to fetch data preview');
      } finally {
        if (generationRef.current === genId) setDataLoading(false);
      }
    } catch (err) {
      if (generationRef.current !== genId) return;
      setAiError(err instanceof Error ? err.message : 'Failed to generate element');
      if (instruction.trim()) {
        setAiPhase('preview');
      } else {
        setAiPhase('idle');
      }
    }
  }, [gleanToken, aiPrompt, existingTypes, buildConfig, variableValues, instruction]);

  const handleReRun = useCallback(async () => {
    if (!gleanToken || !instruction.trim()) return;
    const genId = ++generationRef.current;
    setAiError(null);
    setPreviewData(null);
    setDataLoading(true);
    try {
      const config = buildConfig(dataType);
      const preview = await executeElementPreview({
        instruction,
        dataType,
        dataTypeConfig: config,
        customExplanation: customExplanation || undefined,
        customPromptOverride: promptOverride,
        token: gleanToken,
        variableValues,
      });
      if (generationRef.current !== genId) return;
      setPreviewData(preview.data);
      setPreviewRaw({ prompt: preview.rawPrompt, response: preview.rawResponse });
      if (preview.error) setAiError(preview.error);
    } catch (err) {
      if (generationRef.current !== genId) return;
      setAiError(err instanceof Error ? err.message : 'Execution failed');
    } finally {
      if (generationRef.current === genId) setDataLoading(false);
    }
  }, [gleanToken, instruction, dataType, buildConfig, customExplanation, promptOverride, variableValues]);

  const handleAddFromPreview = useCallback(() => {
    if (!instruction.trim()) return;
    onSave({
      title: title.trim() || undefined,
      instruction: instruction.trim(),
      dataType,
      dataTypeConfig: buildConfig(dataType),
      customExplanation: customExplanation || undefined,
      customPromptOverride: promptOverride,
      previewResult: previewData ? {
        data: previewData,
        rawPrompt: previewRaw?.prompt,
        rawResponse: previewRaw?.response,
      } : undefined,
    });
  }, [instruction, dataType, title, buildConfig, customExplanation, promptOverride, previewData, previewRaw, onSave]);

  const handleBackToPrompt = useCallback(() => {
    generationRef.current++;
    setAiPhase('idle');
    setPreviewData(null);
    setPreviewRaw(null);
    setAiError(null);
    setDataLoading(false);
  }, []);

  const handleManualPreview = useCallback(async () => {
    if (!gleanToken || !instruction.trim()) return;
    setManualPreviewLoading(true);
    setManualPreviewError(null);
    setManualPreviewData(null);
    setShowManualPreview(true);
    try {
      const config = buildConfig(dataType);
      const result = await executeElementPreview({
        instruction: instruction.trim(),
        dataType,
        dataTypeConfig: config,
        customExplanation: customExplanation || undefined,
        customPromptOverride: promptOverride,
        token: gleanToken,
        variableValues,
      });
      setManualPreviewData(result.data);
      setManualPreviewRaw({ prompt: result.rawPrompt, response: result.rawResponse });
      if (result.error) setManualPreviewError(result.error);
    } catch (err) {
      setManualPreviewError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setManualPreviewLoading(false);
    }
  }, [gleanToken, instruction, dataType, buildConfig, customExplanation, promptOverride, variableValues]);

  const handleSaveWithManualPreview = useCallback(() => {
    if (!canSave) return;
    const base = isAgentType
      ? {
          title: title.trim() || selectedAgent?.name || undefined,
          instruction: chatQuery || `Agent: ${selectedAgent?.name || 'Unknown'}`,
          dataType,
          dataTypeConfig: buildConfig(dataType),
          customExplanation: undefined as string | undefined,
          customPromptOverride: undefined as string | undefined,
        }
      : {
          title: title.trim() || undefined,
          instruction: instruction.trim(),
          dataType,
          dataTypeConfig: buildConfig(dataType),
          customExplanation: customExplanation || undefined,
          customPromptOverride: promptOverride,
        };
    onSave({
      ...base,
      previewResult: manualPreviewData ? {
        data: manualPreviewData,
        rawPrompt: manualPreviewRaw?.prompt,
        rawResponse: manualPreviewRaw?.response,
      } : undefined,
    });
  }, [canSave, isAgentType, title, selectedAgent?.name, chatQuery, dataType, instruction, customExplanation, promptOverride, buildConfig, manualPreviewData, manualPreviewRaw, onSave]);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (showEditWarning) { setShowEditWarning(false); return; }
      if (!aiLoading) onClose();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (elementTab === 'manual') handleSave();
      else if (elementTab === 'ai' && aiPhase === 'idle' && aiPrompt.trim() && gleanToken) handleAIGenerate();
      else if (elementTab === 'ai' && aiPhase === 'preview') handleAddFromPreview();
    }
  }, [onClose, handleSave, showEditWarning, elementTab, aiLoading, aiPhase, aiPrompt, gleanToken, handleAIGenerate, handleAddFromPreview]);

  useScrollLock(true);

  useEffect(() => {
    if (elementTab === 'ai' && showTabs && aiPhase === 'idle') {
      const t = setTimeout(() => aiInputRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [elementTab, showTabs, aiPhase]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const Icon = existingDataType ? DATA_TYPE_ICON_MAP[existingDataType] : null;

  const fullPromptPreview = useMemo(() => {
    if (isAgentType || !instruction.trim()) return '';
    return assemblePrompt({
      instruction: instruction.trim(),
      dataType,
      dataTypeConfig: buildConfig(dataType),
      customExplanation: customExplanation || undefined,
      variableValues: {},
    });
  }, [instruction, dataType, customExplanation, isAgentType, buildConfig]);

  const handleConfirmEdit = () => {
    setShowEditWarning(false);
    setIsEditingPrompt(true);
    if (!promptOverride) setPromptOverride(fullPromptPreview);
  };

  const handleResetPrompt = () => {
    setPromptOverride(undefined);
    setIsEditingPrompt(false);
  };

  // ─── Auto-resize textarea to fit content (no internal scrolling) ──────

  const autoResize = useCallback(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
  }, []);

  useEffect(() => {
    autoResize();
  }, [instruction, autoResize]);

  // ─── Variable autocomplete ──────────────────────────────────────────

  const filteredVars = useMemo(() => {
    if (!availableVariables.length) return [];
    const q = varFilter.toLowerCase();
    return availableVariables.filter((v) => v.toLowerCase().includes(q));
  }, [availableVariables, varFilter]);

  const handleInstructionChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const cursor = e.target.selectionStart;
    setInstruction(val);

    const before = val.slice(0, cursor);
    const lastOpen = before.lastIndexOf('[[');
    const lastClose = before.lastIndexOf(']]');

    if (lastOpen !== -1 && lastOpen > lastClose) {
      const partial = before.slice(lastOpen + 2);
      if (!partial.includes('\n')) {
        setTriggerPos(lastOpen);
        setVarFilter(partial);
        setShowVarDropdown(true);
        setVarDropdownIdx(0);
        return;
      }
    }
    setShowVarDropdown(false);
  }, []);

  const insertVariable = useCallback((varName: string) => {
    if (triggerPos === null || !textareaRef.current) return;
    const ta = textareaRef.current;
    const cursor = ta.selectionStart;
    const before = instruction.slice(0, triggerPos);
    const after = instruction.slice(cursor);
    const inserted = `[[${varName}]]`;
    const newValue = before + inserted + after;
    setInstruction(newValue);
    setShowVarDropdown(false);
    setTriggerPos(null);

    requestAnimationFrame(() => {
      const newCursor = before.length + inserted.length;
      ta.setSelectionRange(newCursor, newCursor);
      ta.focus();
    });
  }, [instruction, triggerPos]);

  const handleTextareaKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!showVarDropdown || !filteredVars.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setVarDropdownIdx((i) => (i + 1) % filteredVars.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setVarDropdownIdx((i) => (i - 1 + filteredVars.length) % filteredVars.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      insertVariable(filteredVars[varDropdownIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowVarDropdown(false);
    }
  }, [showVarDropdown, filteredVars, varDropdownIdx, insertVariable]);

  // ─── Overlay rendering ────────────────────────────────────────────────

  const allVarNames = useMemo(() => {
    const seen = new Set(availableVariables.map((v) => v.toLowerCase()));
    const merged = [...availableVariables];
    const sources = [instruction, chatQuery, ...Object.values(fieldValues)];
    for (const source of sources) {
      for (const v of extractVariables(source)) {
        if (!seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); merged.push(v); }
      }
    }
    return merged;
  }, [availableVariables, instruction, chatQuery, fieldValues]);

  const overlayContent = useMemo(() => {
    const segments = parseVariableSegments(instruction);
    return segments.map((seg, i) => {
      if (seg.type === 'text') return <span key={i}>{seg.content}</span>;
      const color = getVariableColor(seg.content, allVarNames);
      return (
        <span key={i} className={`${color.bg} ${color.text} rounded-sm`}>
          {'[[' + seg.content + ']]'}
        </span>
      );
    });
  }, [instruction, allVarNames]);

  // ─── Agent search ─────────────────────────────────────────────────────

  const doAgentSearch = useCallback(async (query: string) => {
    if (!gleanToken) return;
    setAgentSearchLoading(true);
    try {
      const results = await searchAgents(gleanToken, query);
      setAgentSearchResults(results.slice(0, 50));
    } catch {
      setAgentSearchResults([]);
    } finally {
      setAgentSearchLoading(false);
    }
  }, [gleanToken]);

  const handleAgentSearchChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const q = e.target.value;
    setAgentSearchQuery(q);
    if (agentSearchDebounce.current) clearTimeout(agentSearchDebounce.current);
    agentSearchDebounce.current = setTimeout(() => doAgentSearch(q), 300);
  }, [doAgentSearch]);

  // Pre-warm the agent cache when switching to glean_agent type (don't show results yet)
  useEffect(() => {
    if (isAgentType && !selectedAgent && gleanToken) {
      searchAgents(gleanToken, '').catch(() => {});
    }
  }, [isAgentType, selectedAgent, gleanToken]);

  const selectAgent = useCallback(async (agent: GleanAgent) => {
    setAgentSearchQuery('');
    setAgentSearchResults([]);
    if (!title) setTitle(agent.name);

    if (gleanToken) {
      try {
        const schema = await getAgentSchema(agent.id, gleanToken);
        const hasInputFields = schema.input_schema.length > 0;
        const resolvedTrigger = hasInputFields ? 'input_form' as const : 'chat_message' as const;
        setSelectedAgent({ ...agent, triggerType: resolvedTrigger });
        setAgentInputFields(schema.input_schema);
        const defaults: Record<string, string> = {};
        for (const f of schema.input_schema) defaults[f.name] = '';
        setFieldValues(defaults);
      } catch {
        setSelectedAgent(agent);
        setAgentInputFields([]);
        setFieldValues({});
      }
    } else {
      setSelectedAgent(agent);
    }
  }, [gleanToken, title]);

  const handleManualAgentIdSubmit = useCallback(async () => {
    if (!manualAgentId.trim() || !gleanToken) return;
    setManualAgentError('');
    setManualAgentLoading(true);
    try {
      const agent = await getAgentById(manualAgentId.trim(), gleanToken);
      if (agent) {
        await selectAgent(agent);
        setShowAgentIdInput(false);
        setManualAgentId('');
      } else {
        setManualAgentError('Agent not found. Check the ID and try again.');
      }
    } catch {
      setManualAgentError('Failed to fetch agent. Check the ID and try again.');
    } finally {
      setManualAgentLoading(false);
    }
  }, [manualAgentId, gleanToken, selectAgent]);

  const changeAgent = useCallback(() => {
    setSelectedAgent(null);
    setAgentInputFields([]);
    setFieldValues({});
    setChatQuery('');
    setAgentSearchQuery('');
    setAgentSearchResults([]);
    setTimeout(() => agentSearchInputRef.current?.focus(), 50);
  }, []);

  // ─── Field-level variable autocomplete helpers ─────────────────────────

  const filteredFieldVars = useMemo(() => {
    if (!availableVariables.length) return [];
    const q = fieldVarFilter.toLowerCase();
    return availableVariables.filter((v) => v.toLowerCase().includes(q));
  }, [availableVariables, fieldVarFilter]);

  const handleFieldChange = useCallback((fieldName: string, value: string, cursorPos: number) => {
    setFieldValues((prev) => ({ ...prev, [fieldName]: value }));

    const before = value.slice(0, cursorPos);
    const lastOpen = before.lastIndexOf('[[');
    const lastClose = before.lastIndexOf(']]');
    if (lastOpen !== -1 && lastOpen > lastClose) {
      const partial = before.slice(lastOpen + 2);
      if (!partial.includes('\n')) {
        setFieldVarDropdownFor(fieldName);
        setFieldTriggerPos(lastOpen);
        setFieldVarFilter(partial);
        setFieldVarIdx(0);
        return;
      }
    }
    setFieldVarDropdownFor(null);
  }, []);

  const insertFieldVariable = useCallback((fieldName: string, varName: string) => {
    if (fieldTriggerPos === null) return;
    const el = fieldInputRefs.current[fieldName];
    if (!el) return;
    const currentVal = fieldValues[fieldName] || '';
    const cursor = el.selectionStart ?? currentVal.length;
    const before = currentVal.slice(0, fieldTriggerPos);
    const after = currentVal.slice(cursor);
    const inserted = `[[${varName}]]`;
    const newValue = before + inserted + after;
    setFieldValues((prev) => ({ ...prev, [fieldName]: newValue }));
    setFieldVarDropdownFor(null);
    setFieldTriggerPos(null);

    requestAnimationFrame(() => {
      const newCursor = before.length + inserted.length;
      el.setSelectionRange(newCursor, newCursor);
      el.focus();
    });
  }, [fieldValues, fieldTriggerPos]);

  const handleFieldKeyDown = useCallback((fieldName: string, e: React.KeyboardEvent) => {
    if (fieldVarDropdownFor !== fieldName || !filteredFieldVars.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFieldVarIdx((i) => (i + 1) % filteredFieldVars.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFieldVarIdx((i) => (i - 1 + filteredFieldVars.length) % filteredFieldVars.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      insertFieldVariable(fieldName, filteredFieldVars[fieldVarIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setFieldVarDropdownFor(null);
    }
  }, [fieldVarDropdownFor, filteredFieldVars, fieldVarIdx, insertFieldVariable]);

  // Chat query uses the same autocomplete pattern as instruction
  const chatQueryRef = useRef<HTMLTextAreaElement>(null);
  const chatQueryOverlayRef = useRef<HTMLDivElement>(null);
  const [showChatVarDropdown, setShowChatVarDropdown] = useState(false);
  const [chatVarFilter, setChatVarFilter] = useState('');
  const [chatVarIdx, setChatVarIdx] = useState(0);
  const [chatTriggerPos, setChatTriggerPos] = useState<number | null>(null);

  const filteredChatVars = useMemo(() => {
    if (!availableVariables.length) return [];
    const q = chatVarFilter.toLowerCase();
    return availableVariables.filter((v) => v.toLowerCase().includes(q));
  }, [availableVariables, chatVarFilter]);

  const handleChatQueryChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const cursor = e.target.selectionStart;
    setChatQuery(val);

    const before = val.slice(0, cursor);
    const lastOpen = before.lastIndexOf('[[');
    const lastClose = before.lastIndexOf(']]');
    if (lastOpen !== -1 && lastOpen > lastClose) {
      const partial = before.slice(lastOpen + 2);
      if (!partial.includes('\n')) {
        setChatTriggerPos(lastOpen);
        setChatVarFilter(partial);
        setShowChatVarDropdown(true);
        setChatVarIdx(0);
        return;
      }
    }
    setShowChatVarDropdown(false);
  }, []);

  const insertChatVariable = useCallback((varName: string) => {
    if (chatTriggerPos === null || !chatQueryRef.current) return;
    const ta = chatQueryRef.current;
    const cursor = ta.selectionStart;
    const before = chatQuery.slice(0, chatTriggerPos);
    const after = chatQuery.slice(cursor);
    const inserted = `[[${varName}]]`;
    const newValue = before + inserted + after;
    setChatQuery(newValue);
    setShowChatVarDropdown(false);
    setChatTriggerPos(null);

    requestAnimationFrame(() => {
      const newCursor = before.length + inserted.length;
      ta.setSelectionRange(newCursor, newCursor);
      ta.focus();
    });
  }, [chatQuery, chatTriggerPos]);

  const handleChatQueryKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!showChatVarDropdown || !filteredChatVars.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setChatVarIdx((i) => (i + 1) % filteredChatVars.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setChatVarIdx((i) => (i - 1 + filteredChatVars.length) % filteredChatVars.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      insertChatVariable(filteredChatVars[chatVarIdx]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setShowChatVarDropdown(false);
    }
  }, [showChatVarDropdown, filteredChatVars, chatVarIdx, insertChatVariable]);

  const chatQueryOverlayContent = useMemo(() => {
    const segments = parseVariableSegments(chatQuery);
    return segments.map((seg, i) => {
      if (seg.type === 'text') return <span key={i}>{seg.content}</span>;
      const color = getVariableColor(seg.content, allVarNames);
      return (
        <span key={i} className={`${color.bg} ${color.text} rounded-sm`}>
          {'[[' + seg.content + ']]'}
        </span>
      );
    });
  }, [chatQuery, allVarNames]);

  // Auto-resize chat query textarea
  useEffect(() => {
    const ta = chatQueryRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = ta.scrollHeight + 'px';
  }, [chatQuery]);

  // ─── Variable dropdown helper ──────────────────────────────────────────

  const renderVarDropdown = (
    vars: string[],
    idx: number,
    onSelect: (v: string) => void,
  ) => (
    <div className="absolute left-0 right-0 z-10 mt-1 rounded-lg border border-border bg-surface card-shadow-elevated overflow-hidden max-h-[160px] overflow-y-auto">
      {vars.map((v, i) => {
        const color = getVariableColor(v, allVarNames);
        return (
          <button
            key={v}
            type="button"
            onMouseDown={(e) => { e.preventDefault(); onSelect(v); }}
            className={`w-full text-left px-3 py-2 text-sm flex items-center gap-2 transition-colors cursor-pointer ${
              i === idx ? 'bg-accent/10 text-accent' : 'text-heading hover:bg-surface-tertiary'
            }`}
          >
            <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${color.bg} ${color.text}`}>[[</span>
            <span>{v}</span>
            <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${color.bg} ${color.text}`}>]]</span>
          </button>
        );
      })}
    </div>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center animate-overlay-in"
      onClick={(e) => { if (e.target === e.currentTarget && !aiLoading) onClose(); }}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />

      {/* Modal */}
      <div className={`relative w-full mx-4 max-h-[85vh] flex flex-col bg-surface rounded-2xl border border-border card-shadow-elevated animate-modal-in overflow-hidden ${showTabs ? 'max-w-3xl' : 'max-w-2xl'}`}>
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle shrink-0">
          <h2 className="text-sm font-semibold text-heading">
            {isEditing ? 'Configure Element' : 'New Element'}
          </h2>
          {!aiLoading && (
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Tab bar (new elements only, when AI builder is available) */}
        {showTabs && (
          <div className="flex items-center gap-4 px-6 pt-3 border-b border-border-subtle shrink-0">
            <button
              onClick={() => !aiLoading && setElementTab('manual')}
              disabled={aiLoading}
              className={`pb-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer ${
                elementTab === 'manual'
                  ? 'text-heading border-accent'
                  : 'text-muted border-transparent hover:text-heading'
              } ${aiLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              Manual
            </button>
            <button
              onClick={() => !aiLoading && setElementTab('ai')}
              disabled={aiLoading}
              className={`pb-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer flex items-center gap-1.5 ${
                elementTab === 'ai'
                  ? 'text-heading border-accent'
                  : 'text-muted border-transparent hover:text-heading'
              } ${aiLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <Sparkles className="w-3 h-3" />
              Create with AI
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {/* ── AI Tab ── */}
          {elementTab === 'ai' && showTabs && (
            <>
              {/* Phase: Idle — prompt input */}
              {aiPhase === 'idle' && (
                <div className="flex flex-col items-center px-6 py-8">
                  <Sparkles className="w-8 h-8 text-accent mb-3" />
                  <p className="text-sm text-muted mb-6">Describe the element you want and AI will configure it for you.</p>

                  {aiError && (
                    <div className="w-full mb-4 flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{aiError}</span>
                    </div>
                  )}

                  <div className="w-full space-y-4">
                    <textarea
                      ref={aiInputRef}
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && aiPrompt.trim() && !aiLoading && gleanToken) {
                          e.preventDefault();
                          e.stopPropagation();
                          handleAIGenerate();
                        }
                      }}
                      rows={3}
                      placeholder="e.g., Open support tickets assigned to me"
                      className="w-full px-4 py-3 rounded-xl bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint resize-none focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
                    />

                    <div className="flex flex-wrap gap-1.5">
                      {SINGLE_ELEMENT_EXAMPLES.map((ex) => (
                        <button
                          key={ex}
                          onClick={() => setAiPrompt(ex)}
                          className="px-3 py-1.5 rounded-full text-xs text-muted bg-surface-tertiary border border-border-subtle hover:border-accent/30 hover:text-heading transition-colors cursor-pointer"
                        >
                          {ex}
                        </button>
                      ))}
                    </div>

                    <button
                      onClick={handleAIGenerate}
                      disabled={!aiPrompt.trim() || !gleanToken}
                      className="w-full h-11 rounded-xl bg-accent text-white text-sm font-semibold hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center justify-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      Generate Element
                      <span className="text-xs opacity-70 ml-1">{getModifierKey()}+Enter</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Phase: Generating (designing + executing) */}
              {aiPhase === 'designing' && (
                <div className="flex flex-col items-center justify-center px-6 py-16 min-h-[300px]">
                  <div className="relative mb-6">
                    <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center">
                      <Loader2 className="w-6 h-6 text-accent animate-spin" />
                    </div>
                  </div>
                  <p className="text-sm font-medium text-heading mb-1.5 transition-all duration-300">
                    {AI_DESIGNING_MESSAGES[generatingMsgIdx]}
                  </p>
                  <p className="text-xs text-faint">This usually takes about a minute</p>
                </div>
              )}

              {/* Phase: Preview — live element with iteration */}
              {aiPhase === 'preview' && (
                <div className="px-6 py-5 space-y-4">
                  {/* Compact spec summary */}
                  <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-surface-tertiary border border-border-subtle">
                    {(() => {
                      const DtIcon = DATA_TYPE_ICON_MAP[dataType];
                      return DtIcon ? <DtIcon className="w-4 h-4 text-accent shrink-0" /> : null;
                    })()}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-heading truncate">{title || 'Untitled'}</p>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent/10 text-accent font-medium shrink-0">
                      {DATA_TYPE_LABELS[dataType] || dataType}
                    </span>
                  </div>

                  {/* Error with "Add anyway" option */}
                  {aiError && !previewData && (
                    <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <div className="flex-1">
                        <span>{aiError}</span>
                        <button
                          onClick={() => {
                            onSave({
                              title: title.trim() || undefined,
                              instruction: instruction.trim(),
                              dataType,
                              dataTypeConfig: buildConfig(dataType),
                              customExplanation: customExplanation || undefined,
                            });
                          }}
                          className="ml-2 underline hover:text-red-900 cursor-pointer"
                        >
                          Add element anyway
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Non-fatal warning (data present but with error message) */}
                  {aiError && previewData && (
                    <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{aiError}</span>
                    </div>
                  )}

                  {/* Live preview or data loading skeleton */}
                  {dataLoading && !previewData && (
                    <div className="rounded-xl border border-border bg-surface overflow-hidden" style={{ minHeight: 180 }}>
                      <div className="p-4 space-y-3">
                        <div className="flex items-center gap-2 mb-4">
                          <Loader2 className="w-4 h-4 text-accent animate-spin" />
                          <span className="text-xs font-medium text-accent">Fetching live data from Glean...</span>
                        </div>
                        <div className="space-y-2.5 animate-pulse">
                          <div className="h-3 bg-surface-tertiary rounded-full w-4/5" />
                          <div className="h-3 bg-surface-tertiary rounded-full w-3/5" />
                          <div className="h-3 bg-surface-tertiary rounded-full w-full" />
                          <div className="h-3 bg-surface-tertiary rounded-full w-2/3" />
                          <div className="h-3 bg-surface-tertiary rounded-full w-4/5" />
                        </div>
                        <p className="text-[10px] text-faint mt-3">You can review the design above while data loads. This usually takes another minute.</p>
                      </div>
                    </div>
                  )}
                  {previewData && (
                    <div className="rounded-xl border border-border bg-surface overflow-hidden" style={{ minHeight: 180, maxHeight: 400 }}>
                      <div className="p-4 overflow-auto" style={{ maxHeight: 400 }}>
                        {(() => {
                          const Renderer = getRenderer(dataType);
                          return <Renderer data={previewData} />;
                        })()}
                      </div>
                    </div>
                  )}

                  {/* Prompt iteration area */}
                  <div className="space-y-2">
                    <label className="block text-[11px] font-medium text-muted">Refine your prompt and re-run</label>
                    <textarea
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === 'Enter') {
                          e.preventDefault();
                          e.stopPropagation();
                          handleAIGenerate();
                        }
                      }}
                      rows={2}
                      className="w-full px-3 py-2 rounded-lg bg-surface-tertiary border border-border text-xs text-heading placeholder:text-faint resize-none focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
                      placeholder="Adjust your description..."
                    />
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      onClick={handleBackToPrompt}
                      disabled={dataLoading}
                      className="h-9 px-4 rounded-lg text-xs font-medium text-muted hover:text-heading hover:bg-surface-tertiary border border-border-subtle transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Start Over
                    </button>
                    <button
                      onClick={handleAIGenerate}
                      disabled={!aiPrompt.trim() || !gleanToken || dataLoading}
                      className="h-9 px-4 rounded-lg text-xs font-medium text-muted hover:text-heading hover:bg-surface-tertiary border border-border-subtle transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Regenerate
                    </button>
                    <button
                      onClick={handleReRun}
                      disabled={dataLoading}
                      className="h-9 px-4 rounded-lg text-xs font-medium text-muted hover:text-heading hover:bg-surface-tertiary border border-border-subtle transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Re-run
                    </button>
                    <div className="flex-1" />
                    <button
                      onClick={handleAddFromPreview}
                      className="h-9 px-5 rounded-lg bg-accent text-white text-xs font-semibold hover:bg-accent-hover transition-colors cursor-pointer flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Add Element
                      <span className="text-[10px] opacity-70 ml-0.5">{getModifierKey()}+Enter</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ── Manual Tab ── */}
          {elementTab === 'manual' && (
          <div className="px-6 py-5 space-y-5">
          {/* Title */}
          <div>
            <label className="block text-xs font-medium text-heading mb-1.5">
              Name
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={isAgentType && selectedAgent ? selectedAgent.name : 'e.g., Key Metrics, Open Tickets, Snapshot'}
              className="w-full px-3.5 py-2.5 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors leading-relaxed"
              autoFocus
            />
            <p className="text-[11px] text-faint mt-1.5">
              A short, descriptive name shown on the card header
            </p>
          </div>

          {/* ─── Standard data types: Instruction textarea ──────────── */}
          {!isAgentType && (
            <div className="relative">
              <label className="block text-xs font-medium text-heading mb-1.5">
                Instruction
              </label>
              <div className="relative rounded-lg bg-surface-tertiary border border-border focus-within:ring-2 focus-within:ring-accent/20 focus-within:border-accent transition-colors">
                <div
                  ref={overlayRef}
                  aria-hidden="true"
                  className="absolute inset-0 px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words pointer-events-none"
                  style={{ overflow: 'hidden' }}
                >
                  {overlayContent}
                </div>
                <textarea
                  ref={textareaRef}
                  value={instruction}
                  onChange={handleInstructionChange}
                  onKeyDown={handleTextareaKeyDown}
                  onBlur={() => { setTimeout(() => setShowVarDropdown(false), 150); }}
                  placeholder="e.g., Show me open Jira tickets for [[project name]]"
                  className="relative w-full px-3.5 py-2.5 bg-transparent text-sm leading-relaxed resize-none focus:outline-none"
                  style={{ color: 'transparent', caretColor: 'var(--color-heading, #1a1a2e)', overflow: 'hidden', minHeight: '7rem' }}
                />
              </div>

              {showVarDropdown && filteredVars.length > 0 && renderVarDropdown(filteredVars, varDropdownIdx, insertVariable)}

              <p className="text-[11px] text-faint mt-1.5">
                Use <span className="font-mono bg-surface-tertiary px-1 py-0.5 rounded">[[variable name]]</span> to create reusable variables.
                {availableVariables.length > 0 && ' Type [[ to see available variables.'}
                {' '}The system automatically wraps your instruction with data-type formatting rules and output guidelines.
              </p>
            </div>
          )}

          {/* ─── Glean Agent: Agent Selection ───────────────────────── */}
          {isAgentType && !selectedAgent && (
            <div>
              <label className="block text-xs font-medium text-heading mb-1.5">
                Select Agent
              </label>

              {!showAgentIdInput ? (
                <>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-faint" />
                    <input
                      ref={agentSearchInputRef}
                      type="text"
                      value={agentSearchQuery}
                      onChange={handleAgentSearchChange}
                      placeholder="Search for a Glean Agent..."
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
                    />
                  </div>

                  {/* Search results — only show when user has typed a query */}
                  {agentSearchQuery.trim() && (agentSearchResults.length > 0 || agentSearchLoading) && (
                    <div className="mt-2 rounded-lg border border-border bg-surface overflow-hidden max-h-[240px] overflow-y-auto">
                      {agentSearchLoading && agentSearchResults.length === 0 ? (
                        <div className="px-3 py-4 text-xs text-faint text-center">Searching agents...</div>
                      ) : (
                        agentSearchResults.slice(0, 8).map((agent) => (
                          <button
                            key={agent.id}
                            type="button"
                            onClick={() => selectAgent(agent)}
                            className="w-full text-left px-3 py-2.5 hover:bg-surface-tertiary transition-colors cursor-pointer border-b border-border-subtle last:border-b-0"
                          >
                            <div className="flex items-center gap-2">
                              <Bot className="w-3.5 h-3.5 text-muted shrink-0" />
                              <span className="text-sm font-medium text-heading truncate">{agent.name}</span>
                              <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                                agent.triggerType === 'input_form'
                                  ? 'bg-blue-50 text-blue-600'
                                  : 'bg-emerald-50 text-emerald-600'
                              }`}>
                                {agent.triggerType === 'input_form' ? 'Form' : 'Chat'}
                              </span>
                            </div>
                            {agent.description && (
                              <p className="text-[11px] text-muted mt-0.5 line-clamp-1 pl-5.5">{agent.description}</p>
                            )}
                          </button>
                        ))
                      )}
                      {agentSearchResults.length > 8 && (
                        <div className="px-3 py-2 text-[11px] text-faint text-center border-t border-border-subtle">
                          {agentSearchResults.length - 8} more results — refine your search
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowAgentIdInput(true)}
                    className="mt-2 flex items-center gap-1 text-[11px] text-muted hover:text-accent transition-colors cursor-pointer"
                  >
                    <Hash className="w-3 h-3" />
                    or enter Agent ID manually
                  </button>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={manualAgentId}
                      onChange={(e) => { setManualAgentId(e.target.value); setManualAgentError(''); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') handleManualAgentIdSubmit(); }}
                      placeholder="Paste agent ID (e.g., 1fe0961c065b47cabbd34f74130b33a0)"
                      className="flex-1 px-3.5 py-2.5 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors font-mono"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleManualAgentIdSubmit}
                      disabled={!manualAgentId.trim() || manualAgentLoading}
                      className="h-10 px-3 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                    >
                      {manualAgentLoading ? '...' : <ArrowRight className="w-4 h-4" />}
                    </button>
                  </div>
                  {manualAgentError && (
                    <p className="text-[11px] text-red-500 mt-1">{manualAgentError}</p>
                  )}
                  <button
                    type="button"
                    onClick={() => { setShowAgentIdInput(false); setManualAgentId(''); setManualAgentError(''); }}
                    className="mt-2 flex items-center gap-1 text-[11px] text-muted hover:text-accent transition-colors cursor-pointer"
                  >
                    <Search className="w-3 h-3" />
                    back to search
                  </button>
                </>
              )}
            </div>
          )}

          {/* ─── Glean Agent: Selected agent card ───────────────────── */}
          {isAgentType && selectedAgent && (
            <div>
              <label className="block text-xs font-medium text-heading mb-1.5">
                Agent
              </label>
              <div className="flex items-start gap-3 px-3.5 py-3 rounded-lg bg-surface-tertiary border border-border">
                <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4 text-accent" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-heading truncate">{selectedAgent.name}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0 ${
                      selectedAgent.triggerType === 'input_form'
                        ? 'bg-blue-50 text-blue-600'
                        : 'bg-emerald-50 text-emerald-600'
                    }`}>
                      {selectedAgent.triggerType === 'input_form' ? 'Form' : 'Chat'}
                    </span>
                  </div>
                  {selectedAgent.description && (
                    <p className="text-[11px] text-muted mt-0.5 line-clamp-2">{selectedAgent.description}</p>
                  )}
                  <p className="text-[10px] text-faint mt-1 font-mono">{selectedAgent.id}</p>
                </div>
                <button
                  type="button"
                  onClick={changeAgent}
                  className="text-[11px] text-muted hover:text-accent transition-colors cursor-pointer shrink-0 mt-1"
                >
                  Change
                </button>
              </div>
            </div>
          )}

          {/* ─── Glean Agent: Input fields (form-triggered) ─────────── */}
          {isAgentType && selectedAgent && selectedAgent.triggerType === 'input_form' && agentInputFields.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-heading mb-1.5">
                Agent Inputs
              </label>
              <div className="space-y-3">
                {agentInputFields.map((field) => (
                  <div key={field.name} className="relative">
                    <label className="block text-[11px] font-medium text-muted mb-1">
                      {toTitleCase(field.name)}
                      {!field.required && <span className="ml-1 text-faint font-normal">(optional)</span>}
                    </label>
                    <input
                      ref={(el) => { fieldInputRefs.current[field.name] = el; }}
                      type="text"
                      value={fieldValues[field.name] || ''}
                      onChange={(e) => handleFieldChange(field.name, e.target.value, e.target.selectionStart ?? 0)}
                      onKeyDown={(e) => handleFieldKeyDown(field.name, e)}
                      onBlur={() => { setTimeout(() => setFieldVarDropdownFor(null), 150); }}
                      placeholder="Type a value or [[ to use a variable"
                      className="w-full px-3.5 py-2 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
                    />
                    {fieldVarDropdownFor === field.name && filteredFieldVars.length > 0 && renderVarDropdown(
                      filteredFieldVars,
                      fieldVarIdx,
                      (v) => insertFieldVariable(field.name, v),
                    )}
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-faint mt-2">
                All inputs are sent as text. Use <span className="font-mono bg-surface-tertiary px-1 py-0.5 rounded">[[variable]]</span> for dynamic values. Dates should use YYYY-MM-DD format.
              </p>
            </div>
          )}

          {/* ─── Glean Agent: Chat query (chat-triggered) ───────────── */}
          {isAgentType && selectedAgent && selectedAgent.triggerType === 'chat_message' && (
            <div className="relative">
              <label className="block text-xs font-medium text-heading mb-1.5">
                Query to send to the agent
              </label>
              <div className="relative rounded-lg bg-surface-tertiary border border-border focus-within:ring-2 focus-within:ring-accent/20 focus-within:border-accent transition-colors">
                <div
                  ref={chatQueryOverlayRef}
                  aria-hidden="true"
                  className="absolute inset-0 px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words pointer-events-none"
                  style={{ overflow: 'hidden' }}
                >
                  {chatQueryOverlayContent}
                </div>
                <textarea
                  ref={chatQueryRef}
                  value={chatQuery}
                  onChange={handleChatQueryChange}
                  onKeyDown={handleChatQueryKeyDown}
                  onBlur={() => { setTimeout(() => setShowChatVarDropdown(false), 150); }}
                  placeholder="What should the agent do? Use [[variables]] for dynamic values"
                  className="relative w-full px-3.5 py-2.5 bg-transparent text-sm leading-relaxed resize-none focus:outline-none"
                  style={{ color: 'transparent', caretColor: 'var(--color-heading, #1a1a2e)', overflow: 'hidden', minHeight: '5rem' }}
                />
              </div>

              {showChatVarDropdown && filteredChatVars.length > 0 && renderVarDropdown(
                filteredChatVars,
                chatVarIdx,
                insertChatVariable,
              )}

              <p className="text-[11px] text-faint mt-1.5">
                Use <span className="font-mono bg-surface-tertiary px-1 py-0.5 rounded">[[variable name]]</span> for dynamic values.
                {availableVariables.length > 0 && ' Type [[ to see available variables.'}
              </p>
            </div>
          )}

          {/* Data Type */}
          <div>
            <label className="block text-xs font-medium text-heading mb-1.5">
              Data Type
            </label>
            {isEditing && Icon ? (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-surface-tertiary border border-border-subtle">
                <Icon className="w-4 h-4 text-accent" />
                <span className="text-sm text-heading font-medium">
                  {DATA_TYPE_LABELS[existingDataType!]}
                </span>
                <span className="text-[11px] text-faint ml-1">(fixed at creation)</span>
              </div>
            ) : (
              <DataTypeSelector value={dataType} onChange={setDataType} />
            )}
          </div>

          {/* Prompt Preview / Edit — only for non-agent types */}
          {!isAgentType && instruction.trim() && (
            <div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowPromptPreview(!showPromptPreview)}
                  className="flex items-center gap-1.5 text-xs text-muted hover:text-heading transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  {showPromptPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {showPromptPreview ? 'Hide' : 'Preview'} full prompt sent to Glean
                </button>
                {showPromptPreview && !isEditingPrompt && (
                  <button
                    onClick={() => setShowEditWarning(true)}
                    className="flex items-center gap-1 text-[11px] text-faint hover:text-muted transition-colors cursor-pointer ml-auto"
                    title="Edit the system prompt for this element"
                  >
                    <Pencil className="w-3 h-3" />
                    Edit
                  </button>
                )}
                {showPromptPreview && isEditingPrompt && (
                  <button
                    onClick={handleResetPrompt}
                    className="flex items-center gap-1 text-[11px] text-amber-600 hover:text-amber-700 transition-colors cursor-pointer ml-auto"
                    title="Discard edits and restore the auto-generated prompt"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset to default
                  </button>
                )}
              </div>
              {showPromptPreview && (
                <div className="mt-2 rounded-lg border border-border bg-surface-tertiary overflow-hidden">
                  {isEditingPrompt ? (
                    <textarea
                      value={promptOverride ?? fullPromptPreview}
                      onChange={(e) => setPromptOverride(e.target.value)}
                      className="w-full p-3 text-[11px] text-muted leading-relaxed whitespace-pre-wrap break-words min-h-[200px] max-h-[350px] overflow-y-auto font-mono bg-transparent resize-none focus:outline-none"
                    />
                  ) : (
                    <pre className="p-3 text-[11px] text-muted leading-relaxed whitespace-pre-wrap break-words max-h-[250px] overflow-y-auto font-mono">
                      {fullPromptPreview}
                    </pre>
                  )}
                </div>
              )}
              {isEditingPrompt && showPromptPreview && (
                <p className="text-[10px] text-amber-600 mt-1.5 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3 flex-shrink-0" />
                  Custom prompt active — this overrides the auto-generated prompt for this element only.
                </p>
              )}
            </div>
          )}

          {/* ─── Beta notice for Glean Agent ─────────────────────────── */}
          {isAgentType && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-100">
              <Info className="w-3.5 h-3.5 text-amber-500 mt-0.5 shrink-0" />
              <p className="text-[11px] text-amber-700 leading-relaxed">
                <span className="font-medium">Glean Agent tile type is in beta.</span> Agent execution time varies (seconds to minutes). All inputs are sent as text. Agent Write Actions are not supported. The agent's behavior is controlled by its author in the Glean Agent Builder.
              </p>
            </div>
          )}

          {/* ─── Manual Preview Panel ─────────────────────────────────── */}
          {showManualPreview && !isAgentType && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-heading">Preview</label>
                <button
                  onClick={() => { setShowManualPreview(false); setManualPreviewData(null); setManualPreviewError(null); }}
                  className="text-[11px] text-muted hover:text-heading transition-colors cursor-pointer"
                >
                  Hide preview
                </button>
              </div>
              {manualPreviewLoading && (
                <div className="flex flex-col items-center justify-center py-10 rounded-xl border border-border bg-surface-tertiary/50">
                  <Loader2 className="w-5 h-5 text-accent animate-spin mb-2" />
                  <p className="text-xs text-muted">Running element...</p>
                </div>
              )}
              {manualPreviewError && !manualPreviewData && !manualPreviewLoading && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{manualPreviewError}</span>
                </div>
              )}
              {manualPreviewError && manualPreviewData && !manualPreviewLoading && (
                <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-700">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{manualPreviewError}</span>
                </div>
              )}
              {manualPreviewData && !manualPreviewLoading && (
                <div className="rounded-xl border border-border bg-surface overflow-hidden" style={{ minHeight: 120, maxHeight: 350 }}>
                  <div className="p-4 overflow-auto" style={{ maxHeight: 350 }}>
                    {(() => {
                      const Renderer = getRenderer(dataType);
                      return <Renderer data={manualPreviewData} />;
                    })()}
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
          )}
        </div>

        {/* Footer (manual tab or editing) */}
        {elementTab === 'manual' && (
        <div className="flex items-center justify-between px-6 py-4 border-t border-border-subtle bg-surface-secondary/50 shrink-0">
          <p className="text-[11px] text-faint hidden sm:block">
            {getModifierKey()}+Enter to save
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={onClose}
              className="h-9 px-4 rounded-lg text-sm text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
            >
              Cancel
            </button>
            {!isAgentType && canSave && (
              <button
                onClick={handleManualPreview}
                disabled={manualPreviewLoading}
                className="h-9 px-4 rounded-lg text-sm text-muted hover:text-heading border border-border-subtle hover:bg-surface-tertiary transition-colors cursor-pointer flex items-center gap-1.5"
              >
                {manualPreviewLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Eye className="w-3.5 h-3.5" />
                )}
                Preview
              </button>
            )}
            <button
              onClick={manualPreviewData ? handleSaveWithManualPreview : handleSave}
              disabled={!canSave}
              className="h-9 px-5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {isEditing ? 'Save Changes' : 'Add Element'}
            </button>
          </div>
        </div>
        )}
      </div>

      {/* ── Edit Prompt Warning Modal ────────────────────────────────────── */}
      {showEditWarning && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center"
          onClick={(e) => { if (e.target === e.currentTarget) setShowEditWarning(false); }}
        >
          <div className="absolute inset-0 bg-black/30" />
          <div className="relative w-full max-w-sm mx-4 bg-surface rounded-xl border border-border card-shadow-elevated animate-modal-in overflow-hidden">
            <div className="px-5 py-4 space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500 flex-shrink-0" />
                <h3 className="text-sm font-semibold text-heading">Editing the system prompt</h3>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                This prompt controls how Glean structures its response for this element. Modifying it may cause parsing failures or broken rendering if the expected output format changes.
              </p>
              <p className="text-xs text-muted leading-relaxed">
                Your edit applies only to this element and won&apos;t affect others.
              </p>
            </div>
            <div className="flex items-center gap-2 px-5 py-3 border-t border-border-subtle bg-surface-secondary/50">
              <button
                onClick={() => setShowEditWarning(false)}
                className="flex-1 h-8 rounded-lg text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmEdit}
                className="flex-1 h-8 rounded-lg bg-amber-500 text-white text-xs font-medium hover:bg-amber-600 transition-colors cursor-pointer"
              >
                I Understand, Edit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
