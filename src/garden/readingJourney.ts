import { aboutTransitionExtensionScreens } from './aboutJourney'

const continuationScreens = .85 + aboutTransitionExtensionScreens

/** Shared native-scroll dimensions; the gallery still measures its real start. */
export const readingJourney = {
  continuationScreens,
  totalScreens: 1 + continuationScreens,
  exitScreens: .3,
  revealTailScreens: .1,
  navigationLeadScreens: .45,
}
