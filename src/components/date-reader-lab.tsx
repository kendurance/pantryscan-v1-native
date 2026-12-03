import { CameraView, useCameraPermissions } from "expo-camera";
import { Directory, File, Paths } from "expo-file-system";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import {
  createLLMChatSession,
  download,
  isRnExecuTorchError,
  models,
  type LLMChatSession,
  type LLMModel,
} from "react-native-executorch";

import { LabButton } from "./lab-button";
import { LabRow, LabScreen, LabSection } from "./lab-screen";
import { ModelStorageLab } from "./model-storage-lab";
import { PermissionGate } from "./permission-gate";
import { ThemedText } from "./themed-text";
import { ThemedView } from "./themed-view";

import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { deviceDateOrder } from "@/lib/expiry-reader/date-order";
import { parseResponse } from "@/lib/expiry-reader/parse-response";
import { prepareImage } from "@/lib/expiry-reader/prepare-image";
import { ExpiryPrompt, MaxReplyTokens } from "@/lib/expiry-reader/prompt";
import {
  FrameAspect,
  FrameCrop,
  FrameWidth,
  PreviewAspect,
} from "@/lib/expiry-reader/scan-frame";
import { readExpiryDate } from "@/lib/expiry-reader/read-expiry-date";
import { getHealth } from "@/lib/expiry-reader/health";
import type { ParsedDate, SmartDateModelId } from "@/lib/expiry-reader/types";
import { toast } from "@/lib/toast";

/*
 * Phase 0 spike for smart date reading (.claude/PLAN_v1.2.md), kept as the
 * evaluation tool for Phase 6. Unlike `readExpiryDate`, it can switch models,
 * backends, and prompts, and it shows the model's exact reply and timings.
 * Each reply also goes through the app's real parser, so a run shows the date
 * the app would offer.
 */

/**
 * Model and backend pairs. Android resolves `DEFAULT` to the GPU (Vulkan)
 * build when the phone has one. Each entry is a separate download.
 */
const Backends = {
  auto: {
    label: "450M, auto (GPU if supported)",
    config: models.llm.LFM2_5_VL_450M.DEFAULT,
  },
  cpu: {
    label: "450M, CPU",
    config: models.llm.LFM2_5_VL_450M.XNNPACK_8DA4W,
  },
  enhancedCpu: {
    label: "1.6B, CPU (2.5 GB)",
    config: models.llm.LFM2_5_VL_1_6B.XNNPACK_8DA4W,
  },
  // Reads through `readExpiryDate`, exactly as the app will: Standard on CPU,
  // the app's prompt, a fresh session per read, timeouts, and the parser. The
  // lab only downloads the files; the prompt box does not apply.
  app: {
    label: "App reader (450M)",
    config: models.llm.LFM2_5_VL_450M.XNNPACK_8DA4W,
  },
  // Phase 6: each photo through the app reader with Standard, then
  // Enhanced, shown side by side. Needs both models on disk.
  compare: {
    label: "Both models side by side (app reader)",
    config: models.llm.LFM2_5_VL_1_6B.XNNPACK_8DA4W,
  },
} as const;
type Backend = keyof typeof Backends;

// Prompts from the emulator passes (.claude/date-reader-eval.md). Both ask the
// model to copy text as printed and leave converting it to code. No example
// dates: the small model copies them into its answers.
const Prompts = {
  date: {
    label: "Copy date prompt",
    text: [
      "Copy the expiry or best-by date exactly as it is printed on this package, letters and digits as shown.",
      "Reply with only that text, or NONE if no date is legible.",
      "Ignore lot codes, times, and packed or manufactured dates.",
    ].join("\n"),
  },
  // The app's prompt (D4): it leaves choosing the right line to the parser.
  lines: { label: "App prompt (copy lines)", text: ExpiryPrompt },
} as const;
const DraftPrompt = ExpiryPrompt;

// The camera frame is the scan screen's (`scan-frame.ts`), so the lab
// measures what the app ships.

/**
 * A session keeps every earlier message, images included, and feeds all of
 * them back to the model on each turn. `resetOnTurn` only clears the model's
 * cache, not that history, and 0.11 has no way to clear it. So each photo
 * gets a session of its own, or the model would also see every earlier photo.
 */
function createReadSession(files: LLMModel): Promise<LLMChatSession> {
  return createLLMChatSession(files, {
    resetOnTurn: true,
    // Greedy decoding: the same photo and prompt always give the same answer.
    generationConfig: { maxNewTokens: MaxReplyTokens, temperature: 0 },
  });
}

/**
 * Every run is saved in the app's files, so an evaluation session can be
 * collected afterwards with adb: `runs.jsonl` (one run per line) and a copy of
 * the exact image the model saw, named by run id.
 */
const RunLog = new Directory(Paths.document, "date-reader");

function saveRun(
  record: Record<string, unknown>,
  inputUri: string,
  id: number,
) {
  RunLog.create({ idempotent: true, intermediates: true });
  new File(inputUri).copy(new File(RunLog, `${id}.jpg`));
  const log = new File(RunLog, "runs.jsonl");
  if (!log.exists) log.create();
  log.write(`${JSON.stringify(record)}\n`, { append: true });
}

type ModelState =
  | { phase: "unloaded" }
  | { phase: "downloading"; progress: number }
  | { phase: "loading"; downloadMs: number }
  | { phase: "ready"; downloadMs: number; loadMs: number }
  | { phase: "error"; message: string };

type Run = {
  id: number;
  source: "camera" | "file";
  backend: Backend;
  output: string;
  finish: string;
  prepareMs: number;
  /** Image encoding and prompt processing (prefill). */
  prefillMs: number;
  /** Token generation after prefill. */
  decodeMs: number;
  totalMs: number;
  tokens: number;
  /** What the app's parser makes of the reply. */
  parsed: ParsedDate;
  /** App reader runs: the model, and its load and reply times. */
  modelId?: SmartDateModelId;
  loadMs?: number | null;
  readMs?: number | null;
  /** Compare runs: both models' runs of one photo share this. */
  group?: number;
};

export function DateReaderLab() {
  const [permission, requestPermission] = useCameraPermissions();

  return (
    <LabScreen
      title="Date reader"
      description="Photograph a printed expiry date and see the model's raw reply, the date the app would offer, and timings. For the Phase 6 evaluation, pick Both models, fill in the item and its correct date, and each photo is read by Standard and Enhanced side by side. Everything runs on the phone."
    >
      <ModelStorageLab />
      <PermissionGate
        permission={permission}
        request={requestPermission}
        rationale="This lab needs the camera to photograph expiry dates."
      >
        <DateReaderSurface />
      </PermissionGate>
    </LabScreen>
  );
}

function DateReaderSurface() {
  const theme = useTheme();
  const isFocused = useIsFocused();
  const cameraRef = useRef<CameraView>(null);

  const [backend, setBackend] = useState<Backend>("auto");
  const [model, setModel] = useState<ModelState>({ phase: "unloaded" });
  const [prompt, setPrompt] = useState(DraftPrompt);
  // Phase 6 scoring: what is being photographed, and the date printed on it
  // (YYYY-MM-DD, or YYYY-MM for a month-only date). Saved with each run.
  const [item, setItem] = useState("");
  const [expected, setExpected] = useState("");
  // The continuous light, not the flash: glare from a flash hides printed dates.
  const [light, setLight] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState<
    "capturing" | "preparing" | "reading" | "resetting" | null
  >(null);
  const [streamed, setStreamed] = useState("");
  const [runs, setRuns] = useState<Run[]>([]);

  // Loaded imperatively rather than with `useLLMChatSession`, so the download
  // and load times can be measured exactly. This is also the shape Phase 1's
  // `readExpiryDate` will use.
  const sessionRef = useRef<LLMChatSession | null>(null);
  const filesRef = useRef<LLMModel | null>(null);
  const stopBatchRef = useRef(false);
  const [batch, setBatch] = useState<{ index: number; total: number } | null>(
    null,
  );
  const loadAbortRef = useRef<AbortController | null>(null);

  // Leaving the lab frees the model's memory.
  useEffect(
    () => () => {
      loadAbortRef.current?.abort();
      // Also tells a session still loading in replaceSession to dispose itself.
      filesRef.current = null;
      sessionRef.current?.stop();
      sessionRef.current?.dispose();
    },
    [],
  );

  const load = async () => {
    const controller = new AbortController();
    loadAbortRef.current = controller;
    const requestedAt = performance.now();
    setModel({ phase: "downloading", progress: 0 });
    try {
      // A cache hit resolves almost at once; otherwise this is the download.
      const files = await download(Backends[backend].config, {
        signal: controller.signal,
        onProgress: (progress) => setModel({ phase: "downloading", progress }),
      });
      if (controller.signal.aborted) return;

      if (backend === "compare") {
        // Enhanced was fetched above; Standard is the small one.
        await download(Backends.app.config, { signal: controller.signal });
        if (controller.signal.aborted) return;
      }

      const downloadedAt = performance.now();
      const downloadMs = downloadedAt - requestedAt;
      if (backend === "app" || backend === "compare") {
        // The app reader loads the model itself, for every read.
        filesRef.current = files;
        setModel({ phase: "ready", downloadMs, loadMs: 0 });
        return;
      }
      setModel({ phase: "loading", downloadMs });

      const session = await createReadSession(files);
      if (controller.signal.aborted) {
        session.dispose();
        return;
      }
      sessionRef.current = session;
      filesRef.current = files;
      setModel({
        phase: "ready",
        downloadMs,
        loadMs: performance.now() - downloadedAt,
      });
    } catch (error) {
      if (
        controller.signal.aborted ||
        isRnExecuTorchError(error, "DOWNLOAD_ABORTED")
      ) {
        return;
      }
      setModel({
        phase: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const unload = () => {
    loadAbortRef.current?.abort();
    loadAbortRef.current = null;
    sessionRef.current?.dispose();
    sessionRef.current = null;
    filesRef.current = null;
    setModel({ phase: "unloaded" });
  };

  // Swaps the used session for an empty one (see createReadSession). The
  // weights load again, which takes a few seconds.
  const replaceSession = async (used: LLMChatSession) => {
    const files = filesRef.current;
    used.dispose();
    if (sessionRef.current === used) sessionRef.current = null;
    if (!files) return;
    setBusy("resetting");
    try {
      const fresh = await createReadSession(files);
      // Unloaded, or switched backend, while this was loading.
      if (filesRef.current !== files) {
        fresh.dispose();
        return;
      }
      sessionRef.current = fresh;
    } catch (error) {
      setModel({
        phase: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  const readWithApp = async (
    uri: string,
    source: Run["source"],
    name: string | undefined,
    modelId: SmartDateModelId,
    group?: number,
  ) => {
    const startedAt = performance.now();
    setStreamed("");
    setBusy("reading");
    try {
      const result = await readExpiryDate(uri, {
        modelId,
        crop: source === "camera" ? FrameCrop : undefined,
      });
      const totalMs = performance.now() - startedAt;
      const health = getHealth();
      const finished = result.kind !== "error";
      if (!finished) {
        toast.error(
          `App reader (${modelId}): ${result.reason}`,
          result.message ?? "No date was read.",
        );
      } else {
        setPreview(result.imageUri);
        setStreamed(result.raw);
      }
      // Failures are recorded too, so the evaluation can count them.
      const run: Run = {
        id: Date.now(),
        source,
        backend,
        output: finished ? result.raw : "",
        finish: finished ? result.kind : `error: ${result.reason}`,
        prepareMs: 0,
        prefillMs: 0,
        decodeMs: 0,
        totalMs,
        tokens: 0,
        parsed:
          result.kind === "found"
            ? { kind: "found", date: result.date }
            : result.kind === "ambiguous"
              ? { kind: "ambiguous", options: result.options }
              : { kind: "none" },
        modelId,
        loadMs: finished ? health.lastLoadMs : null,
        readMs: finished ? health.lastReadMs : null,
        group,
      };
      setRuns((previous) => [run, ...previous]);
      const record = {
        ...run,
        at: new Date(run.id).toISOString(),
        photo: uri,
        name,
        item: item.trim() || undefined,
        expected: expected.trim() || undefined,
        prompt: ExpiryPrompt,
        dateOrder: deviceDateOrder(),
      };
      if (finished) {
        saveRun(record, result.imageUri, run.id);
      } else {
        saveRun(record, uri, run.id);
      }
    } finally {
      setBusy(null);
    }
  };

  const read = async (uri: string, source: Run["source"], name?: string) => {
    if (backend === "app") return readWithApp(uri, source, name, "standard");
    if (backend === "compare") {
      const group = Date.now();
      await readWithApp(uri, source, name, "standard", group);
      await readWithApp(uri, source, name, "enhanced", group);
      return;
    }
    const session = sessionRef.current;
    if (!session || busy) return;
    const startedAt = performance.now();
    setStreamed("");
    setBusy("preparing");
    try {
      const prepared = await prepareImage(uri, {
        crop: source === "camera" ? FrameCrop : undefined,
      });
      setPreview(prepared.previewUri);

      setBusy("reading");
      const turn = await session.sendMessage(
        [{ kind: "image", image: prepared.image }, prompt],
        (token) => setStreamed((text) => text + token),
      );

      const reply = [...turn.messages]
        .reverse()
        .find((m) => m.role === "assistant");
      const output =
        typeof reply?.content === "string"
          ? reply.content
          : (reply?.content ?? [])
              .filter((part): part is string => typeof part === "string")
              .join("");
      const stats = turn.stats[0];

      const run: Run = {
        id: Date.now(),
        source,
        backend,
        output,
        finish: turn.finishReason,
        prepareMs: prepared.durationMs,
        prefillMs: stats?.prefill.durationMs ?? 0,
        decodeMs: stats?.durationMs ?? 0,
        totalMs: performance.now() - startedAt,
        tokens: stats?.numTokens ?? 0,
        parsed: parseResponse(output, {
          order: deviceDateOrder(),
          today: new Date(),
        }),
      };
      setRuns((previous) => [run, ...previous]);

      saveRun(
        {
          ...run,
          at: new Date(run.id).toISOString(),
          photo: uri,
          name,
          prompt,
        },
        prepared.previewUri,
        run.id,
      );
    } catch (error) {
      toast.error(
        "Read failed",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      if (session.getHistory().length > 0) await replaceSession(session);
      setBusy(null);
    }
  };

  const takePhoto = async () => {
    if (!cameraRef.current || busy) return;
    // Capturing takes a moment, and the preview gives no sign of it.
    setBusy("capturing");
    let photo;
    try {
      photo = await cameraRef.current.takePictureAsync({ quality: 0.9 });
    } catch (error) {
      toast.error(
        "Capture failed",
        error instanceof Error ? error.message : String(error),
      );
    }
    setBusy(null);
    if (!photo) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      await read(photo.uri, "camera");
    } finally {
      // Only the cropped copy is kept (for the preview).
      new File(photo.uri).delete();
    }
  };

  // Several files are read one after another, so a whole evaluation set runs
  // unattended. Stop also cancels the rest of the batch.
  const chooseFiles = async () => {
    if (busy) return;
    const picked = await File.pickFileAsync({
      mimeTypes: "image/*",
      multipleFiles: true,
    });
    if (picked.canceled) return;
    stopBatchRef.current = false;
    try {
      for (const [index, file] of picked.result.entries()) {
        if (stopBatchRef.current) break;
        setBatch({ index: index + 1, total: picked.result.length });
        await read(file.uri, "file", file.name);
      }
    } finally {
      setBatch(null);
    }
  };

  const inputStyle = [
    styles.prompt,
    { color: theme.text, borderColor: theme.textSecondary },
  ];

  return (
    <>
      <LabSection title="Model">
        <LabRow>
          {(Object.keys(Backends) as Backend[]).map((key) => (
            <LabButton
              key={key}
              label={Backends[key].label}
              emphasis={backend === key ? "strong" : "normal"}
              disabled={!!busy}
              onPress={() => {
                // Each backend is a different model file.
                unload();
                setBackend(key);
              }}
            />
          ))}
        </LabRow>
        <LabRow>
          <LabButton
            label={
              model.phase === "unloaded" || model.phase === "error"
                ? "Load model"
                : "Unload model"
            }
            emphasis="strong"
            disabled={!!busy}
            onPress={() =>
              model.phase === "unloaded" || model.phase === "error"
                ? void load()
                : unload()
            }
          />
        </LabRow>
        <ThemedText type="small" themeColor="textSecondary">
          {modelStatus(model)}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {`Numeric dates read as ${deviceDateOrder() === "mdy" ? "month first" : "day first"} (locale ${Intl.DateTimeFormat().resolvedOptions().locale}).`}
        </ThemedText>
      </LabSection>

      <LabSection title="Evaluation label (saved with each app reader run)">
        <TextInput
          value={item}
          onChangeText={setItem}
          placeholder="Item, such as Paprika jar"
          placeholderTextColor={theme.textSecondary}
          style={[
            styles.field,
            { color: theme.text, borderColor: theme.textSecondary },
          ]}
          accessibilityLabel="Item being photographed"
        />
        <TextInput
          value={expected}
          onChangeText={setExpected}
          placeholder="Correct date, new items only: 2028-09-07, or 2027-06"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          style={[
            styles.field,
            { color: theme.text, borderColor: theme.textSecondary },
          ]}
          accessibilityLabel="Correct date printed on the item"
        />
      </LabSection>

      <ThemedView style={styles.preview}>
        {isFocused && (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={light}
          />
        )}
        <View pointerEvents="none" style={styles.frame} />
      </ThemedView>
      <ThemedText type="small" themeColor="textSecondary">
        Fit the date inside the box. Only the boxed area is sent to the model.
        Chosen files are sent whole. Select several to read them in a row.
      </ThemedText>

      <LabRow>
        <LabButton
          label={
            busy === "capturing"
              ? "Capturing…"
              : busy === "preparing"
                ? "Preparing…"
                : busy === "reading"
                  ? "Reading…"
                  : busy === "resetting"
                    ? "Resetting model…"
                    : "Take photo"
          }
          emphasis="strong"
          disabled={model.phase !== "ready" || !!busy}
          onPress={() => void takePhoto()}
        />
        <LabButton
          label={
            batch ? `File ${batch.index} of ${batch.total}` : "Choose files"
          }
          disabled={model.phase !== "ready" || !!busy || !!batch}
          onPress={() => void chooseFiles()}
        />
        <LabButton
          label={light ? "Light off" : "Light on"}
          onPress={() => setLight((on) => !on)}
        />
        {(busy === "reading" || batch) && (
          <LabButton
            label="Stop"
            onPress={() => {
              stopBatchRef.current = true;
              sessionRef.current?.stop();
            }}
          />
        )}
      </LabRow>

      {(busy || streamed) && (
        <LabSection title="Model reply">
          <ThemedText type="code">{streamed || "…"}</ThemedText>
        </LabSection>
      )}

      {preview && (
        <LabSection title="What the model saw">
          <Image
            source={{ uri: preview }}
            style={styles.sent}
            contentFit="contain"
            accessibilityLabel="Image sent to the model"
          />
        </LabSection>
      )}

      {runs.length > 0 && (
        <LabSection title="Runs (newest first)">
          {groupRuns(runs).map((group) => (
            <View key={group[0].id} style={styles.runGroup}>
              {group.map((run) => (
                <ThemedView
                  key={run.id}
                  type="backgroundElement"
                  style={[styles.run, group.length > 1 && styles.runHalf]}
                >
                  <ThemedText type="code" selectable>
                    {run.output.trim() || "(empty)"}
                  </ThemedText>
                  <ThemedText type="smallBold">
                    {parsedLabel(run.parsed)}
                  </ThemedText>
                  <ThemedText
                    type="small"
                    themeColor="textSecondary"
                    selectable
                  >
                    {runDetails(run)}
                  </ThemedText>
                </ThemedView>
              ))}
            </View>
          ))}
          <LabButton label="Clear runs" onPress={() => setRuns([])} />
        </LabSection>
      )}

      <LabSection title="Prompt">
        <TextInput
          value={prompt}
          onChangeText={setPrompt}
          multiline
          style={inputStyle}
          accessibilityLabel="Prompt sent with each photo"
        />
        <LabRow>
          {Object.values(Prompts).map((preset) => (
            <LabButton
              key={preset.label}
              label={preset.label}
              emphasis={prompt === preset.text ? "strong" : "normal"}
              onPress={() => setPrompt(preset.text)}
            />
          ))}
        </LabRow>
      </LabSection>
    </>
  );
}

function modelStatus(model: ModelState): string {
  switch (model.phase) {
    case "unloaded":
      return "Not loaded. The first load downloads the model.";
    case "downloading":
      return `Downloading ${Math.floor(model.progress * 100)}%`;
    case "loading":
      return `Files ready in ${seconds(model.downloadMs)} (near zero when cached). Loading into memory…`;
    case "ready":
      return `Files ready in ${seconds(model.downloadMs)} (near zero when cached). Loaded in ${seconds(model.loadMs)}.`;
    case "error":
      return `Error: ${model.message}`;
  }
}

/**
 * Runs in display order, with a compare pair (same photo, both models) put
 * together so the two show side by side, Standard first.
 */
function groupRuns(runs: Run[]): Run[][] {
  const groups: Run[][] = [];
  for (const run of runs) {
    const last = groups.at(-1);
    if (run.group && last && last[0].group === run.group) {
      last.unshift(run);
    } else {
      groups.push([run]);
    }
  }
  return groups;
}

function runDetails(run: Run): string {
  if (run.modelId) {
    const name = run.modelId === "enhanced" ? "Enhanced" : "Standard";
    const parts =
      run.loadMs != null && run.readMs != null
        ? ` (load ${seconds(run.loadMs)}, reply ${seconds(run.readMs)})`
        : "";
    return `${name} · ${run.source} · ${run.finish}\ntotal ${seconds(run.totalMs)}${parts}`;
  }
  return (
    `${Backends[run.backend].label} · ${run.source} · ${run.finish}\n` +
    `total ${seconds(run.totalMs)} = prepare ${seconds(run.prepareMs)}` +
    ` + prefill ${seconds(run.prefillMs)} + decode ${seconds(run.decodeMs)}` +
    ` (${run.tokens} tokens)`
  );
}

function parsedLabel(parsed: ParsedDate): string {
  switch (parsed.kind) {
    case "found":
      return `App would offer: ${parsed.date}`;
    case "ambiguous":
      return `App would ask: ${parsed.options[0]} or ${parsed.options[1]}`;
    case "none":
      return "App would say: no date found";
  }
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

const styles = StyleSheet.create({
  preview: {
    width: "100%",
    aspectRatio: PreviewAspect,
    borderRadius: Spacing.three,
    overflow: "hidden",
    backgroundColor: "#000000",
    alignItems: "center",
    justifyContent: "center",
  },
  frame: {
    width: `${FrameWidth * 100}%`,
    aspectRatio: FrameAspect,
    borderWidth: 2,
    borderColor: "#ffffff",
    borderRadius: Spacing.two,
  },
  sent: {
    width: "100%",
    aspectRatio: 2,
    backgroundColor: "#000000",
    borderRadius: Spacing.two,
  },
  run: {
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Spacing.two,
  },
  runGroup: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  runHalf: {
    flex: 1,
  },
  field: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  prompt: {
    minHeight: 140,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Spacing.two,
    padding: Spacing.three,
    textAlignVertical: "top",
  },
});
