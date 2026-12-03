import { cachedFileName } from "./model-cache-path";

const Base =
  "https://huggingface.co/software-mansion/react-native-executorch-lfm-2.5/resolve/v0.11.0";

describe("cachedFileName", () => {
  // File names the library itself wrote on the Phase 0 emulator.
  it.each([
    [
      `${Base}/vl_450m/xnnpack/lfm_2_5_vl_450m_xnnpack_8da4w.pte`,
      "316810352_lfm_2_5_vl_450m_xnnpack_8da4w.pte",
    ],
    [
      `${Base}/vl_450m/vulkan/lfm_2_5_vl_450m_vulkan_8da4w.pte`,
      "817860496_lfm_2_5_vl_450m_vulkan_8da4w.pte",
    ],
    [`${Base}/vl_450m/tokenizer.json`, "2673941377_tokenizer.json"],
    [
      `${Base}/vl_450m/tokenizer_config.json`,
      "2186819092_tokenizer_config.json",
    ],
  ])("matches the library for %s", (url, expected) => {
    expect(cachedFileName(url)).toBe(expected);
  });

  it("ignores the query string", () => {
    expect(cachedFileName(`${Base}/vl_450m/tokenizer.json?download=true`)).toBe(
      "2673941377_tokenizer.json",
    );
  });
});
