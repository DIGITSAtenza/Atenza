import { createContext } from 'react'
import '../../styles/live-feed.css'

export interface CampusFeedContextValue {
  orgName: string
  digits: boolean
  rightRail: HTMLElement | null
}

export const CampusFeedContext = createContext<CampusFeedContextValue>({ orgName: 'Campus', digits: false, rightRail: null })
