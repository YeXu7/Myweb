import firstFlower from '../assets/garden-depth/flower-1.webp'
import sakuraFlower from '../assets/garden-depth/flower-sakura.webp'

export const aboutCardCovers = [
  {
    id: 'work',
    number: '01',
    title: 'Work Experience',
    caption: '3 years at Tencent Video · B2B & consumer',
    flower: firstFlower,
    flowerStyle: {},
  },
  {
    id: 'capabilities',
    number: '02',
    title: 'Capabilities',
    caption: 'Systems, user insight & AI in practice',
    flower: sakuraFlower,
    // Match the white flower's occupied area in the same 76px frame.
    flowerStyle: { transform: 'scale(.93)' },
  },
] as const
