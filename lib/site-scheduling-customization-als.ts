/**
 * Server-only AsyncLocalStorage bridge for scheduling customization.
 * Import from API / Node entrypoints — never from client components.
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import {
  registerSchedulingCustomizationAls,
  type SiteSchedulingCustomizationSettings,
} from '@/lib/site-scheduling-customization'

const als = new AsyncLocalStorage<SiteSchedulingCustomizationSettings>()

registerSchedulingCustomizationAls({
  getStore: () => als.getStore(),
  run: (settings, fn) => als.run(settings, fn),
})
