// assistant-ui registry (MIT): https://github.com/assistant-ui/assistant-ui
import { useEffect, useLayoutEffect } from 'react';

const hasWindow = typeof window !== 'undefined';

export const useIsomorphicLayoutEffect = hasWindow ? useLayoutEffect : useEffect;
