# Expo HAS CHANGED

Read the exact versioned docs at https://docs.expo.dev/versions/v58.0.0/ before writing any code.

# On-device AI

`react-native-executorch` is pinned to 0.11.x. Read https://docs.swmansion.com/react-native-executorch/docs/ (Version 0.11.x) before writing code that uses it. Its pre-0.11 API (`initExecutorch`, resource fetcher adapters, `useLLM`) is legacy: do not use it.

Import the library only from platform-split files (a `.web.ts` stub beside each native file), so the static web export never loads it.
