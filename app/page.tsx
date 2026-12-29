"use client";

import React from "react";
import type {
  Platform,
  ContentType,
  EmotionTone,
  GenerateStatus,
  HookResult,
  GenerateResponse,
  ImageAnalysisResult,
  PlatformSatisfaction,
} from "@/lib/types";
import { useHistory } from "@/hooks/useHistory";
import { useFavorites } from "@/hooks/useFavorites";
import { useCreativeTaskSession } from "@/hooks/useCreativeTaskSession";
import { useTopicQueue } from "@/hooks/useTopicQueue";
import { TopicQueueBar } from "@/components/TopicQueueBar";
import { AdoptionBanner } from "@/components/AdoptionBanner";
import { TopicProgressionPanel } from "@/components/TopicProgressionPanel";
import type { TopicAngleOption, TopicQueueItem, TopicProgressionPlan } from "@/lib/progression/types";
import { adoptVariantInBatch, freezeBrief, isBriefDirty, replaceWithVariant, restoreReplacedHook, withTaskSnapshot, type FrozenBrief } from "@/lib/workbench/taskState";
import { useAnalytics } from "@/hooks/useAnalytics";
import {
  createTaskId,
  getOrCreateAnonymousCreatorId,
  shouldSampleFeedback,
  type CreatorFeedbackRequest,
  type CreatorFeedbackSubmission,
} from "@/lib/creatorFeedback";
import { AppHeader } from "@/components/AppHeader";
import { InputPanel } from "@/components/InputPanel";
import { SkeletonCards } from "@/components/SkeletonCards";
import { HookGrid } from "@/components/HookGrid";
import { HistoryDrawer } from "@/components/HistoryDrawer";
import { FavoritesDrawer } from "@/components/FavoritesDrawer";
import { CreatorFeedbackDialog } from "@/components/CreatorFeedbackDialog";
import {
  CreativeCoachWorkspace,
  type CreativeCoachWorkspaceHandle,
  type CreativeCoachWorkspaceState,
} from "@/components/CreativeCoachWorkspace";
import { isCreativeCoachEnabled } from "@/lib/creativeCoachClient";
import { buildWorkbenchBrief, hooksToSeedCandidates } from "@/lib/creativeWorkbench";
import { GENERATION_ERROR_COPY, HOME_COPY } from "@/content/copy";
import {
  ArrowClockwise,
  CheckCircle,
  Copy,
  Heart,
  WarningCircle,
} from "@phosphor-icons/react";

function lastSavedBatch(): GenerateResponse | null {
  if (typeof window === "undefined") return null;
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem("ai-hook-lab-history") ?? "[]");
    return Array.isArray(value) && value.length > 0 && Array.isArray(value[0]?.hooks) ? value[0] as GenerateResponse : null;
  } catch { return null; }
}

const subscribeHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export default function Home() {
  const hydrated = React.useSyncExternalStore(subscribeHydration, clientSnapshot, serverSnapshot);
  const coachEnabled = isCreativeCoachEnabled(process.env.NEXT_PUBLIC_AGENT_COACH_ENABLED);
  const [topic, setTopic] = React.useState(() => lastSavedBatch()?.topic ?? "");
  const [angles, setAngles] = React.useState<TopicAngleOption[]>([]);
  const [progressionPlan, setProgressionPlan] = React.useState<TopicProgressionPlan | null>(null);
  const [progressionLoading, setProgressionLoading] = React.useState(false);
  const [progressionError, setProgressionError] = React.useState("");
  const [factEntries, setFactEntries] = React.useState<Record<number, string>>({});
  const [activeTopicId, setActiveTopicId] = React.useState<string | null>(null);
  const [platform, setPlatform] = React.useState<Platform>(() => lastSavedBatch()?.platform ?? "xiaohongshu");
  const [contentType, setContentType] = React.useState<ContentType>(() => lastSavedBatch()?.contentType ?? "video");
  const [status, setStatus] = React.useState<GenerateStatus>(() => lastSavedBatch() ? "done" : "idle");
  const [hooks, setHooks] = React.useState<HookResult[]>(() => lastSavedBatch()?.hooks ?? []);
  const [targetAudience, setTargetAudience] = React.useState("");
  const [emotionTone, setEmotionTone] = React.useState<EmotionTone | "">("");
  const [wordLimit, setWordLimit] = React.useState(80);
  const [analysis, setAnalysis] = React.useState<GenerateResponse["analysis"] | null>(null);
  const [error, setError] = React.useState<{ title: string; message: string } | null>(null);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [favoritesOpen, setFavoritesOpen] = React.useState(false);
  const [imagePreviewUrl, setImagePreviewUrl] = React.useState<string | null>(null);
  const [imageAnalysis, setImageAnalysis] = React.useState<ImageAnalysisResult | null>(null);
  const [imageDescriptionDisabled, setImageDescriptionDisabled] = React.useState(false);
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [imageAnalysisError, setImageAnalysisError] = React.useState<string | null>(null);
  const [currentTaskId, setCurrentTaskId] = React.useState<string | null>(() => lastSavedBatch()?.taskId ?? null);
  const [currentBatchContext, setCurrentBatchContext] = React.useState<{
    taskId: string;
    rootTaskId: string;
    frozenBrief: FrozenBrief;
    platform: Platform;
    contentType: ContentType;
    templateVersion?: string;
    promptVariant?: string;
  } | null>(() => { const latest = lastSavedBatch(); return latest?.rootTaskId && latest.frozenBrief && latest.taskId ? { taskId: latest.taskId, rootTaskId: latest.rootTaskId, frozenBrief: latest.frozenBrief, platform: latest.platform, contentType: latest.contentType, templateVersion: latest.templateVersion, promptVariant: latest.promptVariant } : null; });
  const [feedbackRequest, setFeedbackRequest] = React.useState<CreatorFeedbackRequest | null>(null);
  const [coachOpen, setCoachOpen] = React.useState(false);
  const [coachAssisted, setCoachAssisted] = React.useState(false);
  const [coachState, setCoachState] = React.useState<CreativeCoachWorkspaceState | null>(null);
  const [anonymousCreatorId] = React.useState(() => {
    if (typeof window === "undefined") return "";
    return getOrCreateAnonymousCreatorId(window.localStorage);
  });
  const imageRequestRef = React.useRef<AbortController | null>(null);
  const imageRequestIdRef = React.useRef(0);
  const imagePreviewRef = React.useRef<string | null>(null);
  const touchedSinceUploadRef = React.useRef({
    topic: false,
    platform: false,
    contentType: false,
    emotionTone: false,
  });
  const sampledTaskIdsRef = React.useRef(new Set<string>());
  const coachWorkspaceRef = React.useRef<CreativeCoachWorkspaceHandle>(null);

  const { history, loaded: historyLoaded, addToHistory, deleteHistory, clearAll, toggleFavorite: toggleHistoryFavorite, updateHook } = useHistory();
  const { favorites, snapshots, toggleFavorite } = useFavorites(history);
  const { tasks: creativeTasks, activeRef: activeCreativeTaskRef, pendingRef: generationPendingRef,
    start: startCreativeTask, adopt: adoptCreativeTask, editFinal: editCreativeFinal, switchTask: switchCreativeTask, activeTask } = useCreativeTaskSession();
  const generationRequestIdRef = React.useRef(0);
  const pendingRegenerateRef = React.useRef(false);
  const [pendingRegenerate, setPendingRegenerate] = React.useState(false);
  const { track, trackSatisfaction, hasDecisionFeedbackForTask, stats } = useAnalytics();
  const topicQueue = useTopicQueue();
  const restoredTopicRef = React.useRef(false);
  const progressionRequestIdRef = React.useRef(0);

  const switchTopic = React.useCallback((item: TopicQueueItem) => {
    restoredTopicRef.current = true;
    try { window.localStorage.setItem("ai-hook-lab:active-topic:v1", item.id); } catch { /* memory fallback */ }
    generationRequestIdRef.current += 1;
    progressionRequestIdRef.current += 1;
    generationPendingRef.current = false;
    setActiveTopicId(item.id);
    setTopic(item.framedTopic ?? item.rawTopic);
    setPlatform(item.platform);
    setContentType(item.contentType);
    setTargetAudience(item.targetAudience ?? "");
    setEmotionTone(item.emotionTone ?? "");
    setWordLimit(item.wordLimit);
    setAngles([]);
    setProgressionPlan(item.progressionPlan ?? null);
    setProgressionLoading(false);
    setProgressionError("");
    setFactEntries(Object.fromEntries(item.factConstraints.map((fact, index) =>
      [item.selectedAngleLabel ? index : index + 1, fact])));
    const latestBatch = history.find((entry) => entry.rootTaskId === item.activeRootTaskId);
    setHooks(latestBatch?.hooks ?? []);
    setAnalysis(latestBatch?.analysis ?? null);
    setStatus(latestBatch ? "done" : "idle");
    setCurrentBatchContext(latestBatch && item.activeRootTaskId && latestBatch.frozenBrief ? {
      taskId: latestBatch.taskId ?? latestBatch.id, rootTaskId: item.activeRootTaskId,
      frozenBrief: latestBatch.frozenBrief, platform: latestBatch.platform, contentType: latestBatch.contentType,
      templateVersion: latestBatch.templateVersion, promptVariant: latestBatch.promptVariant,
    } : null);
    setCurrentTaskId(latestBatch?.taskId ?? null);
    switchCreativeTask(item.activeRootTaskId ?? null);
    document.getElementById("topic")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [history, switchCreativeTask, generationPendingRef]);
  React.useEffect(() => {
    if (restoredTopicRef.current || !topicQueue.items.length) return;
    const storedId = window.localStorage.getItem("ai-hook-lab:active-topic:v1");
    const item = topicQueue.items.find((entry) => entry.id === storedId) ?? topicQueue.items[0]!;
    const timer = window.setTimeout(() => switchTopic(item), 0);
    return () => window.clearTimeout(timer);
  }, [topicQueue.items, switchTopic]);
  const addTopic = (title: string, parentTopicId?: string) => topicQueue.add(title, {
    platform, contentType, targetAudience, emotionTone, wordLimit, parentTopicId,
  });
  const fetchProgression = async (mode: "angles" | "plan", candidate?: HookResult) => {
    if (progressionLoading) return;
    const requestId = ++progressionRequestIdRef.current;
    setProgressionLoading(true);
    setProgressionError("");
    try {
      const brief = currentBatchContext?.frozenBrief;
      const response = await fetch("/api/topic-progression", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, topic: mode === "angles" ? topic : brief?.topic ?? topic,
          platform: mode === "angles" ? platform : brief?.platform ?? platform,
          contentType: mode === "angles" ? contentType : brief?.contentType ?? contentType,
          adoptedHookId: candidate?.id, adoptedHookText: activeTask?.editedFinalText ?? candidate?.text,
          factConstraints: (topicQueue.items.find((item) => item.id === activeTopicId)?.factConstraints
            ?? [0, 1, 2, 3].map((index) => factEntries[index])).filter(Boolean).map((fact) => fact.slice(0, 120)) }),
      });
      const result = await response.json();
      if (requestId !== progressionRequestIdRef.current) return;
      if (!response.ok) throw new Error(result.message ?? result.error ?? "请稍后重试");
      if (mode === "angles") { setAngles(result as TopicAngleOption[]); track("topic_angle_generated", { platform }); }
      else { track("topic_plan_generated", { platform: brief?.platform ?? platform }); setProgressionPlan(result as TopicProgressionPlan); if (activeTopicId) topicQueue.savePlan(activeTopicId, result as TopicProgressionPlan); }
    } catch (caught) { if (requestId === progressionRequestIdRef.current) setProgressionError(caught instanceof Error ? caught.message : "请稍后重试"); }
    finally { if (requestId === progressionRequestIdRef.current) setProgressionLoading(false); }
  };

  const handleCoachFinalized = React.useCallback((response: GenerateResponse, confirmedImageDescription?: string) => {
    if (response.taskId && history.some((item) => item.taskId === response.taskId)) return;
    const sourceBrief = currentBatchContext?.frozenBrief.topic === response.topic &&
      currentBatchContext.frozenBrief.platform === response.platform ? currentBatchContext.frozenBrief : undefined;
    const frozenBrief = freezeBrief({ topic: response.topic, platform: response.platform, contentType: response.contentType,
      targetAudience: response.targetAudience ?? sourceBrief?.targetAudience ?? targetAudience,
      emotionTone: response.emotionTone ?? sourceBrief?.emotionTone ?? emotionTone,
      wordLimit: response.wordLimit ?? sourceBrief?.wordLimit ?? wordLimit,
      imageDescription: confirmedImageDescription });
    const task = startCreativeTask(frozenBrief, true);
    const selected = response.hooks.length === 1 ? response.hooks[0] : undefined;
    const batch = withTaskSnapshot({ ...response,
      hooks: response.hooks.map((hook) => ({ ...hook, adopted: hook.id === selected?.id })) }, task);
    if (selected) adoptCreativeTask(task.rootTaskId, selected);
    setCoachAssisted(true);
    setStatus("done");
    setHooks(batch.hooks);
    addToHistory(batch);
    if (activeTopicId) topicQueue.patch(activeTopicId, { activeRootTaskId: task.rootTaskId,
      status: selected ? "finalized" : "reviewing", progressionPlan: undefined,
      adoptedHookSnapshot: selected ? { id: selected.id, text: selected.text } : undefined });
    setProgressionPlan(null);
    setCurrentTaskId(batch.taskId ?? null);
    setCurrentBatchContext({ taskId: batch.taskId ?? task.rootTaskId, rootTaskId: task.rootTaskId,
      frozenBrief, platform: batch.platform, contentType: batch.contentType,
      templateVersion: batch.templateVersion, promptVariant: batch.promptVariant });
  }, [addToHistory, startCreativeTask, adoptCreativeTask, activeTopicId, topicQueue, history, targetAudience, emotionTone,
    wordLimit, currentBatchContext]);

  const workbenchBrief = React.useMemo(() => buildWorkbenchBrief({
    topic,
    platform,
    contentType,
    targetAudience,
    emotionTone,
    wordLimit,
    imageDescription: imageDescriptionDisabled ? undefined : imageAnalysis?.imageDescription,
  }), [
    contentType,
    emotionTone,
    imageAnalysis?.imageDescription, imageDescriptionDisabled,
    platform,
    targetAudience,
    topic,
    wordLimit,
  ]);

  const handleClarify = React.useCallback(() => {
    if (!coachEnabled) return;
    setCoachOpen(true);
    setCoachAssisted(true);
    void coachWorkspaceRef.current?.startClarification(workbenchBrief);
  }, [coachEnabled, workbenchBrief]);

  const handlePolish = React.useCallback(() => {
    if (!coachEnabled || hooks.length === 0) return;
    setCoachOpen(true);
    setCoachAssisted(true);
    void coachWorkspaceRef.current?.startPolishing(
      currentBatchContext ? buildWorkbenchBrief({ ...currentBatchContext.frozenBrief, targetAudience: currentBatchContext.frozenBrief.targetAudience ?? "", emotionTone: currentBatchContext.frozenBrief.emotionTone ?? "", wordLimit: currentBatchContext.frozenBrief.wordLimit ?? 80 }) : workbenchBrief,
      hooksToSeedCandidates(hooks),
    );
  }, [coachEnabled, hooks, workbenchBrief, currentBatchContext]);

  const handleCoachCandidates = React.useCallback((nextHooks: HookResult[]) => {
    if (nextHooks.length === 0) return;
    setHooks(nextHooks);
    setAnalysis(null);
    setStatus("done");
    setCoachAssisted(true);
  }, []);

  const handleCoachStateChange = React.useCallback(
    (nextState: CreativeCoachWorkspaceState | null) => setCoachState(nextState),
    [],
  );

  React.useEffect(
    () => () => {
      imageRequestRef.current?.abort();
      if (imagePreviewRef.current) URL.revokeObjectURL(imagePreviewRef.current);
    },
    []
  );

  const handleTopicChange = React.useCallback((value: string) => {
    if (imagePreviewRef.current) touchedSinceUploadRef.current.topic = true;
    if (!activeTopicId && value !== topic) setFactEntries({});
    setTopic(value);
  }, [activeTopicId, topic]);

  const handlePlatformChange = React.useCallback((value: Platform) => {
    if (imagePreviewRef.current) touchedSinceUploadRef.current.platform = true;
    setPlatform(value);
  }, []);

  const handleContentTypeChange = React.useCallback((value: ContentType) => {
    if (imagePreviewRef.current) touchedSinceUploadRef.current.contentType = true;
    setContentType(value);
  }, []);

  const handleEmotionToneChange = React.useCallback((value: EmotionTone | "") => {
    if (imagePreviewRef.current) touchedSinceUploadRef.current.emotionTone = true;
    setEmotionTone(value);
  }, []);

  const handleClearImage = React.useCallback(() => {
    imageRequestRef.current?.abort();
    imageRequestRef.current = null;
    imageRequestIdRef.current += 1;
    if (imagePreviewRef.current) URL.revokeObjectURL(imagePreviewRef.current);
    imagePreviewRef.current = null;
    touchedSinceUploadRef.current = {
      topic: false,
      platform: false,
      contentType: false,
      emotionTone: false,
    };
    setImagePreviewUrl(null);
    setImageAnalysis(null);
    setImageAnalysisError(null);
    setIsAnalyzing(false);
  }, []);

  const handleImageSelect = React.useCallback(async (file: File) => {
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
    const maxBytes = 5 * 1024 * 1024;

    if (!allowedTypes.has(file.type)) {
      setImageAnalysisError("仅支持 JPEG、PNG 或 WebP 图片");
      return;
    }
    if (file.size === 0) {
      setImageAnalysisError("图片内容为空，请选择其他图片");
      return;
    }
    if (file.size > maxBytes) {
      setImageAnalysisError("图片不能超过 5MB");
      return;
    }

    imageRequestRef.current?.abort();
    const requestId = imageRequestIdRef.current + 1;
    imageRequestIdRef.current = requestId;
    const controller = new AbortController();
    imageRequestRef.current = controller;

    if (imagePreviewRef.current) URL.revokeObjectURL(imagePreviewRef.current);
    const nextPreviewUrl = URL.createObjectURL(file);
    imagePreviewRef.current = nextPreviewUrl;
    touchedSinceUploadRef.current = {
      topic: false,
      platform: false,
      contentType: false,
      emotionTone: false,
    };
    setImagePreviewUrl(nextPreviewUrl);
    setImageAnalysis(null);
    setImageAnalysisError(null);
    setIsAnalyzing(true);

    const formData = new FormData();
    formData.append("image", file);

    try {
      const response = await fetch("/api/analyze-image", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      const data = (await response.json().catch(() => null)) as
        | ImageAnalysisResult
        | { error?: string; message?: string }
        | null;

      if (requestId !== imageRequestIdRef.current) return;
      if (!response.ok) {
        const apiError = data as { error?: string; message?: string } | null;
        throw new Error(apiError?.message ?? "截图识别失败，请稍后重试");
      }

      const result = data as ImageAnalysisResult;
      setImageAnalysis(result);
      if (!touchedSinceUploadRef.current.topic) setTopic(result.topic);
      if (!touchedSinceUploadRef.current.platform) setPlatform(result.suggestedPlatform);
      if (!touchedSinceUploadRef.current.contentType) setContentType(result.suggestedContentType);
      if (!touchedSinceUploadRef.current.emotionTone) setEmotionTone(result.suggestedEmotionTone);
    } catch (caught) {
      if (controller.signal.aborted || requestId !== imageRequestIdRef.current) return;
      setImageAnalysisError(
        caught instanceof Error ? caught.message : "无法连接到图片识别服务，请稍后重试"
      );
    } finally {
      if (requestId === imageRequestIdRef.current) {
        imageRequestRef.current = null;
        setIsAnalyzing(false);
      }
    }
  }, []);

  const findHookContext = React.useCallback(
    (id: string) => {
      const currentHook = hooks.find((hook) => hook.id === id);
      if (currentHook) {
        return {
          hook: currentHook,
          platform: currentBatchContext?.platform ?? platform,
          contentType: currentBatchContext?.contentType ?? contentType,
          taskId: currentTaskId ?? currentBatchContext?.taskId,
        };
      }

      for (const item of history) {
        const historyHook = item.hooks.find((hook) => hook.id === id);
        if (historyHook) {
          return {
            hook: historyHook,
            platform: item.platform,
            contentType: item.contentType,
            taskId: item.taskId,
          };
        }
      }

      return null;
    },
    [contentType, currentBatchContext, currentTaskId, history, hooks, platform]
  );

  const openFeedback = React.useCallback(
    (request: Omit<CreatorFeedbackRequest, "promptId" | "anonymousCreatorId">) => {
      if (!anonymousCreatorId) return false;
      const promptId = createTaskId();
      const nextRequest: CreatorFeedbackRequest = {
        ...request,
        promptId,
        anonymousCreatorId,
      };
      track("creator_feedback", { ...nextRequest, status: "shown" });
      setFeedbackRequest(nextRequest);
      return true;
    },
    [anonymousCreatorId, track],
  );

  const performGenerate = React.useCallback(async (regenerate = false, rejectionReasons: string[] = [], override?: Partial<FrozenBrief>) => {
    if ((!topic.trim() && !override?.topic && !regenerate) || isAnalyzing || (regenerate && generationPendingRef.current)) return;
    const draft = freezeBrief({ topic, platform, contentType, targetAudience, emotionTone, wordLimit,
      imageDescription: imageDescriptionDisabled ? undefined : imageAnalysis?.imageDescription,
      factConstraints: topicQueue.items.find((item) => item.id === activeTopicId)?.factConstraints
        ?? [0, 1, 2, 3].map((index) => factEntries[index]).filter(Boolean),
      ...override });
    const task = regenerate && currentBatchContext
      ? creativeTasks.find((item) => item.rootTaskId === currentBatchContext.rootTaskId) ?? startCreativeTask(currentBatchContext.frozenBrief)
      : startCreativeTask(draft, !currentBatchContext ||
        isBriefDirty(draft, currentBatchContext.frozenBrief));
    const brief = task.frozenBrief;
    const taskId = createTaskId();
    const requestId = ++generationRequestIdRef.current;
    generationPendingRef.current = true;
    setStatus("loading");
    setError(null);
    setCoachOpen(false);
    setCoachAssisted(false);
    setCoachState(null);
    const startedAt = Date.now();
    track("generation_start", { anonymousCreatorId, taskId, platform: brief.platform, contentType: brief.contentType });
    try {
      const res = await fetch("/api/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...brief, rejectionReasons, taskId }),
      });
      const data = await res.json();
      if (!res.ok) throw { title: data.error ?? GENERATION_ERROR_COPY.failedTitle,
        message: data.message ?? GENERATION_ERROR_COPY.failedMessage };
      const response = data as GenerateResponse;
      const batch = withTaskSnapshot({ ...response, taskId: response.taskId ?? taskId }, task);
      if (requestId !== generationRequestIdRef.current || activeCreativeTaskRef.current !== task.rootTaskId) return;
      addToHistory(batch);
      setCurrentTaskId(taskId);
      const newRoot = task.rootTaskId !== currentBatchContext?.rootTaskId;
      if (newRoot) { progressionRequestIdRef.current += 1; setProgressionLoading(false); setProgressionPlan(null); }
      if (activeTopicId) topicQueue.patch(activeTopicId, { activeRootTaskId: task.rootTaskId, status: "reviewing",
        ...(newRoot ? { progressionPlan: undefined, adoptedHookSnapshot: undefined } : {}) });
      setHooks(batch.hooks);
      setAnalysis(batch.analysis ?? null);
      setCurrentBatchContext({ taskId, rootTaskId: task.rootTaskId, frozenBrief: brief,
        platform: brief.platform, contentType: brief.contentType,
        templateVersion: batch.templateVersion, promptVariant: batch.promptVariant });
      setStatus("done");
      const avgScore = batch.hooks.length ? batch.hooks.reduce((sum, hook) => sum + (hook.overallScore ?? 0), 0) / batch.hooks.length : 0;
      const avgClickScore = batch.hooks.length ? batch.hooks.reduce((sum, hook) => sum + (hook.clickScore ?? 0), 0) / batch.hooks.length : 0;
      track("generation_complete", { anonymousCreatorId, taskId, platform: brief.platform,
        contentType: brief.contentType, model: batch.model, templateVersion: batch.templateVersion,
        promptVariant: batch.promptVariant, hookCount: batch.hooks.length, avgScore, avgClickScore,
        durationMs: Date.now() - startedAt, badcaseTags: batch.hooks.flatMap((hook) => hook.badcaseTags ?? []) });
    } catch (caught) {
      if (caught && typeof caught === "object" && "title" in caught) track("generation_error", { anonymousCreatorId, taskId, error: "生成失败" });
      else track("generation_error", { anonymousCreatorId, taskId, error: "网络错误" });
      if (requestId !== generationRequestIdRef.current || activeCreativeTaskRef.current !== task.rootTaskId) return;
      const failure = caught && typeof caught === "object" && "title" in caught
        ? caught as { title: string; message: string }
        : { title: GENERATION_ERROR_COPY.networkTitle, message: GENERATION_ERROR_COPY.networkMessage };
      setError(failure);
      setStatus(hooks.length ? "done" : "error");
    } finally {
      if (requestId === generationRequestIdRef.current) generationPendingRef.current = false;
    }
  }, [topic, platform, contentType, targetAudience, emotionTone, wordLimit, imageAnalysis,
    isAnalyzing, imageDescriptionDisabled, addToHistory, anonymousCreatorId, track, creativeTasks, activeCreativeTaskRef, generationPendingRef, startCreativeTask, currentBatchContext, hooks.length, activeTopicId, topicQueue, factEntries]);

  const handleGenerate = React.useCallback(() => {
    if (!topic.trim() || status === "loading" || isAnalyzing) return;

    const activeTaskId = currentBatchContext?.taskId ?? currentTaskId;
    const eligibleForSample =
      status === "done" &&
      hooks.length > 0 &&
      activeTaskId &&
      !hooks.some((hook) => hook.adopted) &&
      !hasDecisionFeedbackForTask(activeTaskId) &&
      !sampledTaskIdsRef.current.has(activeTaskId) &&
      shouldSampleFeedback(activeTaskId);

    if (eligibleForSample && activeTaskId && !pendingRegenerateRef.current) {
      sampledTaskIdsRef.current.add(activeTaskId);
      const representative = hooks[0];
      const opened = openFeedback({
        trigger: "sampled_before_regenerate",
        scope: "batch",
        taskId: activeTaskId,
        platform: currentBatchContext?.platform ?? platform,
        contentType: currentBatchContext?.contentType ?? contentType,
        templateVersion: currentBatchContext?.templateVersion ?? representative?.templateVersion,
        promptVariant: currentBatchContext?.promptVariant ?? representative?.promptVariant,
        modelBadcaseTags: [...new Set(hooks.flatMap((hook) => hook.badcaseTags ?? []))],
      });
      if (opened) return;
    }

    void performGenerate();
  }, [
    contentType,
    currentBatchContext,
    currentTaskId,
    hasDecisionFeedbackForTask,
    hooks,
    isAnalyzing,
    openFeedback,
    performGenerate,
    platform,
    status,
    topic,
  ]);

  const handleToggleFavorite = React.useCallback(
    (id: string) => {
      const willFavorite = !favorites.includes(id);
      const context = findHookContext(id);
      toggleFavorite(id, context ? { ...context, topic: history.find((item) => item.taskId === context.taskId)?.topic ?? currentBatchContext?.frozenBrief.topic ?? topic, rootTaskId: history.find((item) => item.taskId === context.taskId)?.rootTaskId ?? currentBatchContext?.rootTaskId } : undefined);
      toggleHistoryFavorite(id);
      track(willFavorite ? "hook_favorited" : "hook_unfavorited", {
        anonymousCreatorId,
        taskId: context?.taskId,
        hookId: id,
        platform: context?.platform,
        contentType: context?.contentType,
        templateVersion: context?.hook.templateVersion,
        promptVariant: context?.hook.promptVariant,
        clickScore: context?.hook.clickScore,
      });
    },
    [anonymousCreatorId, favorites, findHookContext, toggleFavorite, toggleHistoryFavorite, track, history, currentBatchContext, topic]
  );

  const handleToggleAdopted = React.useCallback(
    (id: string) => {
      const context = findHookContext(id);
      const current = context?.hook;
      const adopted = !current?.adopted;
      const rootTaskId = history.find((item) => item.taskId === context?.taskId)?.rootTaskId
        ?? (hooks.some((hook) => hook.id === id) ? currentBatchContext?.rootTaskId : undefined);
      if (!rootTaskId) return;
      adoptCreativeTask(rootTaskId, adopted ? current : undefined);
      const sameBatch = rootTaskId === currentBatchContext?.rootTaskId;
      const owningTopic = topicQueue.items.find((item) => item.activeRootTaskId === rootTaskId);
      if (owningTopic) topicQueue.patch(owningTopic.id, {
        status: adopted ? "finalized" : "reviewing",
        adoptedHookSnapshot: adopted && current ? { id, text: current.text } : undefined,
        progressionPlan: undefined,
      });
      if (sameBatch) {
        progressionRequestIdRef.current += 1;
        setProgressionLoading(false);
        setProgressionPlan(null);
        setHooks((prev) => prev.map((hook) => ({ ...hook, adopted: adopted && hook.id === id })));
      }
      if (rootTaskId) history.filter((item) => item.rootTaskId === rootTaskId).forEach((item) => item.hooks.forEach((hook) => updateHook(hook.id, (entry) => ({ ...entry, adopted: adopted && hook.id === id }))));
      else updateHook(id, (hook) => ({ ...hook, adopted }));
      track(adopted ? "hook_adopted" : "hook_unadopted", {
        anonymousCreatorId,
        taskId: context?.taskId,
        hookId: id,
        platform: context?.platform,
        contentType: context?.contentType,
        templateVersion: context?.hook.templateVersion,
        promptVariant: context?.hook.promptVariant,
        clickScore: context?.hook.clickScore,
      });
      if (adopted && context?.taskId) {
        openFeedback({
          trigger: "adoption",
          scope: "hook",
          taskId: context.taskId,
          hookId: id,
          platform: context.platform,
          contentType: context.contentType,
          templateVersion: context.hook.templateVersion,
          promptVariant: context.hook.promptVariant,
          clickScore: context.hook.clickScore,
          modelBadcaseTags: context.hook.badcaseTags,
        });
      }
    },
    [anonymousCreatorId, findHookContext, openFeedback, track, updateHook, history, currentBatchContext, adoptCreativeTask, hooks, topicQueue]
  );

  const invalidateVariantPlan = (rootTaskId: string, selected?: HookResult) => {
    progressionRequestIdRef.current += 1;
    setProgressionLoading(false);
    setProgressionPlan(null);
    const owningTopic = topicQueue.items.find((item) => item.activeRootTaskId === rootTaskId);
    if (owningTopic) topicQueue.patch(owningTopic.id, {
      progressionPlan: undefined, status: selected ? "finalized" : "reviewing",
      adoptedHookSnapshot: selected ? { id: selected.id, text: selected.text } : undefined,
    });
  };

  const handleVariants = (hookId: string, variants: HookResult[]) => {
    if (!currentBatchContext || activeCreativeTaskRef.current !== currentBatchContext.rootTaskId) return;
    setHooks((previous) => previous.map((hook) => hook.id === hookId ? { ...hook, variants } : hook));
    updateHook(hookId, (hook) => ({ ...hook, variants }));
  };

  const handleRestoreVariant = (hook: HookResult) => {
    if (!hook.originalHook || !currentBatchContext) return;
    const restored = restoreReplacedHook(hook);
    setHooks((previous) => previous.map((item) => item.id === hook.id ? restored : item));
    updateHook(hook.id, () => restored);
    if (hook.adopted) {
      adoptCreativeTask(currentBatchContext.rootTaskId, restored);
      invalidateVariantPlan(currentBatchContext.rootTaskId, restored);
    }
  };

  const handleVariant = (originalId: string, candidate: HookResult, action: "replace" | "adopt" | "favorite") => {
    if (!currentBatchContext || activeCreativeTaskRef.current !== currentBatchContext.rootTaskId) return;
    const rootTaskId = currentBatchContext.rootTaskId;
    const context = { hook: candidate, platform: currentBatchContext.platform, contentType: currentBatchContext.contentType,
      topic: currentBatchContext.frozenBrief.topic, rootTaskId };
    if (action === "favorite") { if (!favorites.includes(candidate.id)) toggleFavorite(candidate.id, context); return; }
    if (action === "replace") {
      const original = hooks.find((hook) => hook.id === originalId);
      if (!original) return;
      const replacement = replaceWithVariant(original, candidate);
      setHooks((previous) => previous.map((hook) => hook.id === originalId ? replacement : hook));
      updateHook(originalId, () => replacement);
      if (original.adopted) {
        adoptCreativeTask(rootTaskId, replacement);
        invalidateVariantPlan(rootTaskId, replacement);
      }
      return;
    }
    adoptCreativeTask(rootTaskId, candidate);
    invalidateVariantPlan(rootTaskId, candidate);
    const updated = adoptVariantInBatch(hooks, candidate);
    setHooks(updated);
    addToHistory(withTaskSnapshot({ taskId: createTaskId(), hooks: updated,
      generatedAt: new Date().toISOString(), topic: context.topic, platform: context.platform, contentType: context.contentType },
      { rootTaskId, frozenBrief: currentBatchContext.frozenBrief }));
  };

  const handleSetSatisfaction = React.useCallback(
    (id: string, rating: PlatformSatisfaction) => {
      const update = (hook: HookResult): HookResult =>
        hook.id === id ? { ...hook, platformSatisfaction: rating } : hook;
      const context = findHookContext(id);
      const wasAlreadyLow = Boolean(
        context?.hook.platformSatisfaction && context.hook.platformSatisfaction <= 3,
      );
      setHooks((prev) => prev.map(update));
      updateHook(id, (hook) => ({ ...hook, platformSatisfaction: rating }));
      trackSatisfaction(id, rating, {
        anonymousCreatorId,
        taskId: context?.taskId,
        platform: context?.platform,
        contentType: context?.contentType,
        templateVersion: context?.hook.templateVersion,
        promptVariant: context?.hook.promptVariant,
        clickScore: context?.hook.clickScore,
      });
      if (rating <= 3 && !wasAlreadyLow && context?.taskId) {
        openFeedback({
          trigger: "low_satisfaction",
          scope: "hook",
          taskId: context.taskId,
          hookId: id,
          platform: context.platform,
          contentType: context.contentType,
          templateVersion: context.hook.templateVersion,
          promptVariant: context.hook.promptVariant,
          clickScore: context.hook.clickScore,
          modelBadcaseTags: context.hook.badcaseTags,
        });
      }
    },
    [anonymousCreatorId, findHookContext, openFeedback, trackSatisfaction, updateHook]
  );

  const handleCopyHook = React.useCallback(
    (hook: HookResult) => {
      const context = findHookContext(hook.id);
      track("hook_copied", {
        anonymousCreatorId,
        taskId: context?.taskId ?? currentTaskId,
        hookId: hook.id,
        style: hook.style,
        platform: context?.platform ?? currentBatchContext?.platform,
        contentType: context?.contentType ?? currentBatchContext?.contentType,
        templateVersion: hook.templateVersion,
        promptVariant: hook.promptVariant,
        clickScore: hook.clickScore,
      });
    },
    [anonymousCreatorId, findHookContext, track, currentBatchContext, currentTaskId]
  );

  const handleRejectBatch = React.useCallback(() => {
    const taskId = currentBatchContext?.taskId ?? currentTaskId;
    if (!taskId) return;
    const representative = hooks[0];
    pendingRegenerateRef.current = true;
    setPendingRegenerate(true);
    openFeedback({
      trigger: "explicit_batch_reject",
      scope: "batch",
      taskId,
      platform: currentBatchContext?.platform ?? platform,
      contentType: currentBatchContext?.contentType ?? contentType,
      templateVersion: currentBatchContext?.templateVersion ?? representative?.templateVersion,
      promptVariant: currentBatchContext?.promptVariant ?? representative?.promptVariant,
      modelBadcaseTags: [...new Set(hooks.flatMap((hook) => hook.badcaseTags ?? []))],
    });
  }, [contentType, currentBatchContext, currentTaskId, hooks, openFeedback, platform]);

  const handleCoachRewrite = React.useCallback((candidateId: string) => {
    setCoachOpen(true);
    void coachWorkspaceRef.current?.rewriteCandidate(candidateId);
  }, []);

  const handleCoachSelect = React.useCallback((candidateId: string) => {
    setCoachOpen(true);
    void coachWorkspaceRef.current?.selectCandidate(candidateId);
  }, []);

  const canCoachReject = Boolean(
    coachState?.needsInput && coachState.allowedCommands.includes("reject_batch"),
  );

  const coachActions = React.useMemo(() => {
    if (
      !coachState?.hasCandidates ||
      coachState.status === "completed" ||
      coachState.status === "cancelled"
    ) {
      return undefined;
    }
    return {
      onRewrite: handleCoachRewrite,
      onSelect: handleCoachSelect,
      canRewrite: coachState.needsInput && coachState.allowedCommands.includes("rewrite_candidate"),
      canSelect: coachState.needsInput && coachState.allowedCommands.includes("select_candidate"),
      canReject: canCoachReject,
      selectedIds: coachState.selectedCandidateId ? [coachState.selectedCandidateId] : [],
      recommendedIds: coachState.recommendedIds,
      comparisonExplanations: coachState.comparisonExplanations,
    };
  }, [canCoachReject, coachState, handleCoachRewrite, handleCoachSelect]);

  const handleResultRejectBatch = React.useCallback(() => {
    if (canCoachReject) {
      setCoachOpen(true);
      void coachWorkspaceRef.current?.rejectBatch();
      return;
    }
    handleRejectBatch();
  }, [canCoachReject, handleRejectBatch]);

  const regenerateForFeedback = React.useCallback((taskId: string) =>
    currentBatchContext?.taskId === taskId &&
    !isBriefDirty({ topic, platform, contentType, targetAudience, emotionTone, wordLimit,
      imageDescription: imageDescriptionDisabled ? undefined : imageAnalysis?.imageDescription,
      factConstraints: topicQueue.items.find((item) => item.id === activeTopicId)?.factConstraints
        ?? [0, 1, 2, 3].map((index) => factEntries[index]).filter(Boolean) }, currentBatchContext.frozenBrief), [currentBatchContext, topic, platform, contentType, targetAudience, emotionTone, wordLimit,
      imageDescriptionDisabled, imageAnalysis?.imageDescription, activeTopicId, topicQueue.items, factEntries]);

  const handleFeedbackSkip = React.useCallback(() => {
    const request = feedbackRequest;
    if (!request) return;
    track("creator_feedback", { ...request, status: "skipped" });
    if (request.trigger === "explicit_batch_reject") { pendingRegenerateRef.current = false; setPendingRegenerate(false); }
    setFeedbackRequest(null);
    if (request.trigger === "sampled_before_regenerate" || request.trigger === "explicit_batch_reject") {
      window.setTimeout(() => void performGenerate(regenerateForFeedback(request.taskId)), 0);
    }
  }, [feedbackRequest, performGenerate, track, regenerateForFeedback]);

  const handleFeedbackSubmit = React.useCallback(
    (submission: CreatorFeedbackSubmission) => {
      const request = feedbackRequest;
      if (!request) return;
      const responseFields =
        submission.usageOutcome === "direct_use"
          ? { usageOutcome: submission.usageOutcome }
          : submission;
      track("creator_feedback", { ...request, status: "submitted", ...responseFields });
      setFeedbackRequest(null);
      if (request.trigger === "sampled_before_regenerate" || request.trigger === "explicit_batch_reject") {
        pendingRegenerateRef.current = false;
        setPendingRegenerate(false);
        window.setTimeout(() => void performGenerate(regenerateForFeedback(request.taskId), submission.reasonTags), 0);
      }
    },
    [feedbackRequest, performGenerate, track, regenerateForFeedback],
  );

  const draftDirty = currentBatchContext ? isBriefDirty({ topic, platform, contentType, targetAudience, emotionTone, wordLimit,
    imageDescription: imageDescriptionDisabled ? undefined : imageAnalysis?.imageDescription,
    factConstraints: topicQueue.items.find((item) => item.id === activeTopicId)?.factConstraints
        ?? [0, 1, 2, 3].map((index) => factEntries[index]).filter(Boolean) }, currentBatchContext.frozenBrief) : false;

  if (!hydrated) return <div className="min-h-screen" aria-label="正在加载创作工作台" />;

  return (
    <div className="min-h-screen">
      <AppHeader
        favoritesCount={favorites.length}
        historyCount={history.length}
        onOpenFavorites={() => setFavoritesOpen(true)}
        onOpenHistory={() => setHistoryOpen(true)}
      />

      <TopicQueueBar items={topicQueue.items} activeId={activeTopicId} warning={topicQueue.storageWarning} full={topicQueue.items.length >= 30}
        onAdd={(title) => { const item = addTopic(title); if (item) { track("topic_queued", { platform }); switchTopic(item); } }} onSelect={switchTopic} onRemove={(item) => {
          topicQueue.remove(item.id);
          if (activeTopicId === item.id) {
            const next = topicQueue.items.find((entry) => entry.id !== item.id);
            if (next) switchTopic(next);
            else { setActiveTopicId(null); try { window.localStorage.removeItem("ai-hook-lab:active-topic:v1"); } catch { /* memory fallback */ } }
          }
        }} />
      <main className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-6 pb-20 md:px-6 md:py-8 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
        <InputPanel
          coachEnabled={coachEnabled}
          contentType={contentType}
          emotionTone={emotionTone}
          imageAnalysis={imageAnalysis}
          imageDescriptionDisabled={imageDescriptionDisabled}
          onImageDescriptionDisabledChange={setImageDescriptionDisabled}
          onImageDescriptionChange={(value) => setImageAnalysis((previous) => previous ? { ...previous, imageDescription: value } : previous)}
          imageAnalysisError={imageAnalysisError}
          imagePreviewUrl={imagePreviewUrl}
          isAnalyzing={isAnalyzing}
          onClearImage={handleClearImage}
          onClarify={handleClarify}
          onGenerate={handleGenerate}
          onAngles={() => void fetchProgression("angles")}
          angles={angles}
          anglesLoading={progressionLoading}
          onSelectAngle={(angle, fact, generate) => {
            const factConstraints = [fact.trim(), ...[1, 2, 3].map((index) => factEntries[index] ?? "")];
            setFactEntries((previous) => ({ ...previous, 0: fact.trim() }));
            setTopic(angle.framedTopic); setTargetAudience(angle.suggestedAudience);
            if (activeTopicId) topicQueue.patch(activeTopicId, { framedTopic: angle.framedTopic,
              selectedAngleLabel: angle.label, factConstraints, status: "framed" });
            track("topic_angle_adopted", { platform });
            if (generate) void performGenerate(false, [], { topic: angle.framedTopic,
              targetAudience: angle.suggestedAudience, factConstraints });
          }}
          onClearAngles={() => setAngles([])}
          onImageSelect={handleImageSelect}
          platform={platform}
          setContentType={handleContentTypeChange}
          setEmotionTone={handleEmotionToneChange}
          setPlatform={handlePlatformChange}
          setTargetAudience={setTargetAudience}
          setTopic={handleTopicChange}
          setWordLimit={setWordLimit}
          status={status}
          primary={!activeTask?.adoptedHookId && !draftDirty}
          targetAudience={targetAudience}
          topic={topic}
          wordLimit={wordLimit}
        />

        <div aria-live="polite" className="min-w-0 space-y-4">
          {currentBatchContext && <div className="editorial-panel p-3 text-xs text-[var(--color-graphite)]">
            本批快照：{currentBatchContext.frozenBrief.platform} · {currentBatchContext.frozenBrief.contentType} · {currentBatchContext.frozenBrief.wordLimit} 字 · {currentBatchContext.frozenBrief.topic}
            {draftDirty && <div className="mt-2 text-[var(--color-warning)]">左侧输入已修改（草稿），下方候选仍对应上一版主题。<button className="button-primary ml-2" onClick={() => void performGenerate()} type="button">按新输入生成</button></div>}
          </div>}
          {progressionError && <p role="alert" className="text-sm text-[var(--color-danger)]">{progressionError}</p>}
          {activeTask?.adoptedHookId && <AdoptionBanner primary={!draftDirty} text={activeTask.editedFinalText ?? activeTask.originalText ?? ""} original={activeTask.originalText ?? ""} wordLimit={activeTask.frozenBrief.wordLimit ?? 80}
            onEdit={(value) => { editCreativeFinal(activeTask.rootTaskId, value);
              progressionRequestIdRef.current += 1; setProgressionLoading(false); setProgressionPlan(null);
              if (activeTopicId) topicQueue.patch(activeTopicId, { progressionPlan: undefined }); }}
            onRestore={() => { editCreativeFinal(activeTask.rootTaskId, undefined);
              progressionRequestIdRef.current += 1; setProgressionLoading(false); setProgressionPlan(null);
              if (activeTopicId) topicQueue.patch(activeTopicId, { progressionPlan: undefined }); }}
            onCopy={() => track("hook_copied", { anonymousCreatorId, taskId: currentTaskId, platform, kind: "final" })}
            onCancel={() => handleToggleAdopted(activeTask.adoptedHookId!)} onAdvance={() => { const candidate = history.flatMap((item) => item.hooks).find((hook) => hook.id === activeTask.adoptedHookId) ?? hooks.find((hook) => hook.id === activeTask.adoptedHookId); if (candidate) void fetchProgression("plan", candidate); }} />}
          {progressionLoading && <p role="status" className="editorial-panel p-3 text-sm">正在推进话题…</p>}
          {progressionPlan && <TopicProgressionPanel plan={progressionPlan} facts={factEntries}
            onRegenerate={() => { const candidate = hooks.find((hook) => hook.id === activeTask?.adoptedHookId)
              ?? history.flatMap((item) => item.hooks).find((hook) => hook.id === activeTask?.adoptedHookId);
              if (candidate) void fetchProgression("plan", candidate); }}
            onCopy={(kind) => track("hook_copied", { anonymousCreatorId, taskId: currentTaskId, platform, kind })} onFactChange={(step, value) => { const next = { ...factEntries, [step]: value }; setFactEntries(next);
            if (activeTopicId) {
              const selectedAngle = topicQueue.items.find((item) => item.id === activeTopicId)?.selectedAngleLabel;
              topicQueue.patch(activeTopicId, { factConstraints: selectedAngle
                ? [0, 1, 2, 3].map((index) => next[index] ?? "")
                : [1, 2, 3].map((index) => next[index] ?? "") });
            } }}
            onAdd={(title) => { if (addTopic(title, activeTopicId ?? undefined)) track("topic_spinoff_created", { platform }); }} onSwitch={(title) => { const item = addTopic(title, activeTopicId ?? undefined); if (item) { track("topic_spinoff_created", { platform }); switchTopic(item); } }} />}

          {status === "idle" && (
            <section className="editorial-panel overflow-hidden">
              <div className="grid min-h-[430px] content-between p-5 sm:p-7">
                <div>
                  <p className="text-xs font-extrabold text-[var(--color-accent)]">准备生成</p>
                  <h2 className="mt-4 max-w-[14ch] text-3xl font-black leading-[1.05] tracking-[-0.035em] sm:text-4xl">
                    {HOME_COPY.initialTitle}
                  </h2>
                  <p className="mt-4 max-w-[58ch] text-sm leading-6 text-[var(--color-graphite)]">
                    {HOME_COPY.initialDescription}
                  </p>
                </div>
                <div className="mt-12 grid gap-px overflow-hidden rounded-[10px] border border-[var(--color-line)] bg-[var(--color-line)] sm:grid-cols-3">
                  {[
                    { icon: Copy, title: "放在一起比较", text: "同一主题一次查看 10 种表达。" },
                    { icon: Heart, title: "先保留下来", text: "看到合适的开头，可以留着以后再用。" },
                    { icon: CheckCircle, title: "确定最终版本", text: "比较和修改后，再标记最终选择。" },
                  ].map(({ icon: Icon, title, text }) => (
                    <div className="bg-[var(--color-surface)] p-4" key={title}>
                      <Icon aria-hidden="true" className="text-[var(--color-accent)]" size={19} weight="bold" />
                      <h3 className="mt-3 text-sm font-extrabold">{title}</h3>
                      <p className="mt-1 text-xs leading-5 text-[var(--color-muted)]">{text}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {status === "loading" && (hooks.length ? <p role="status" className="editorial-panel p-4">正在生成新一批；上一批仍可查看和复制。</p> : <SkeletonCards />)}

          {(status === "error" || status === "done") && error && (
            <section className="editorial-panel p-5 sm:p-6" role="alert">
              <WarningCircle aria-hidden="true" className="text-[var(--color-danger)]" size={28} weight="fill" />
              <p className="mt-4 text-xs font-extrabold text-[var(--color-danger)]">生成未完成</p>
              <h2 className="mt-2 text-xl font-black">{error.title}</h2>
              <p className="mt-2 max-w-[62ch] whitespace-pre-wrap text-sm leading-6 text-[var(--color-graphite)]">
                {error.message}
              </p>
              <button className="button-secondary mt-5" onClick={handleGenerate} type="button">
                <ArrowClockwise aria-hidden="true" size={16} weight="bold" />
                重新尝试
              </button>
              {status === "done" && <button className="button-secondary ml-2" onClick={() => setError(null)} type="button">关闭提示</button>}
            </section>
          )}

          {(status === "done" || status === "loading") && hooks.length > 0 && (
            <HookGrid
              analysis={analysis}
              favoritedIds={favorites}
              hooks={hooks}
              frozenBrief={currentBatchContext?.frozenBrief}
              onVariant={handleVariant}
              onVariants={handleVariants}
              onRestoreOriginal={handleRestoreVariant}
              coachActions={coachActions}
              coachAssisted={coachAssisted}
              coachEnabled={coachEnabled}
              onCopyHook={handleCopyHook}
              onPolish={handlePolish}
              onRejectBatch={handleResultRejectBatch}
              onSetSatisfaction={handleSetSatisfaction}
              onToggleAdopted={handleToggleAdopted}
              onToggleFavorite={handleToggleFavorite}
            />
          )}

          {status === "done" && (
            <section aria-label="当前浏览器的操作记录" className="editorial-panel grid grid-cols-2 overflow-hidden sm:grid-cols-4">
              {[
                { label: "生成完成率", value: `${stats.completionRate}%` },
                { label: "保留事件率", value: `${stats.favoriteRate}%` },
                { label: "最终版本标记率", value: `${stats.adoptionRate}%` },
                { label: "平台表达评分", value: stats.avgPlatformSatisfaction ? `${stats.avgPlatformSatisfaction}/5` : "暂无" },
              ].map((item) => (
                <div className="border-b border-r border-[var(--color-line)] p-3.5 last:border-r-0 sm:border-b-0" key={item.label}>
                  <p className="text-[11px] font-bold text-[var(--color-muted)]">{item.label}</p>
                  <p className="mt-1 text-xl font-black tabular-nums">{item.value}</p>
                </div>
              ))}
            </section>
          )}
        </div>
      </main>

      {coachEnabled && (
        <CreativeCoachWorkspace
          currentBrief={workbenchBrief}
          onCandidatesChange={handleCoachCandidates}
          onFinalized={handleCoachFinalized}
          onOpenChange={setCoachOpen}
          onStateChange={handleCoachStateChange}
          open={coachOpen}
          ref={coachWorkspaceRef}
          track={track}
        />
      )}

      <HistoryDrawer
        history={history}
        loaded={historyLoaded}
        onClearAll={clearAll}
        onClose={() => setHistoryOpen(false)}
        onDelete={deleteHistory}
        onToggleFavorite={toggleHistoryFavorite}
        open={historyOpen}
      />
      <FavoritesDrawer
        snapshots={snapshots}
        onClose={() => setFavoritesOpen(false)}
        onCopyHook={handleCopyHook}
        onSetSatisfaction={handleSetSatisfaction}
        onToggleAdopted={handleToggleAdopted}
        onToggleFavorite={handleToggleFavorite}
        open={favoritesOpen}
      />
      <CreatorFeedbackDialog
        onCancel={() => { if (pendingRegenerate) { pendingRegenerateRef.current = false; setPendingRegenerate(false); setFeedbackRequest(null); } else setFeedbackRequest(null); }}
        key={feedbackRequest?.promptId ?? "feedback-closed"}
        onSkip={handleFeedbackSkip}
        onSubmit={handleFeedbackSubmit}
        request={feedbackRequest}
      />
    </div>
  );
}
