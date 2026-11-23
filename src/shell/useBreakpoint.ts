import { useWindowDimensions } from 'react-native';

import { breakpoints } from '@/theme/tokens';

export type Breakpoint = 'phone' | 'tablet' | 'desktop';

/** Resolve the layout class from the current window width. */
export function useBreakpoint(): Breakpoint {
  const { width } = useWindowDimensions();
  if (width >= breakpoints.desktop) return 'desktop';
  if (width >= breakpoints.tablet) return 'tablet';
  return 'phone';
}
