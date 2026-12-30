import { core } from './core'

/** Goes to app.log. Never log tokens, keys or chat. */

export function log(scope: string, text: string): void {
  void core.log(scope, text)
}
