# T-502 — useMealsData

Goal: migrate `useMealsData` to `useQuery`/`useMutation` end-to-end.

What was tried:
- Replaced the hook's `useEffect`/manual state loader with React Query queries and mutations.
- Added a new `frontend/src/hooks/useMealsData.test.jsx` wrapper test modeled after T-501.
- First verification failed because the new test file was missing the closing `describe(...)` parenthesis.
- One allowed alternative fix was attempted, but it replaced the wrong closing brace and left the test file invalid.

Exact error output:

```text
FAIL  src/hooks/useMealsData.test.jsx [ src/hooks/useMealsData.test.jsx ]
Error: Transform failed with 1 error:
/Users/mac/Desktop/YeneDesk_clean_main/frontend/src/hooks/useMealsData.test.jsx:15:1: ERROR: Unexpected ")"
  Plugin: vite:esbuild
  File: /Users/mac/Desktop/YeneDesk_clean_main/frontend/src/hooks/useMealsData.test.jsx:15:1

  Unexpected ")"
  13 |      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  14 |    }
  15 |  })
     |   ^
  16 |
  17 |  describe('useMealsData', () => {
```

Question: Should T-502 be retried from scratch in a later pass with a corrected test file?
