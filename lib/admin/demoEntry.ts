/**
 * The Demo Admin tile on the sign-in screen. It asks first and the portal signs in once
 * it is on screen: signing in from outside /admin would show the app's splash and land
 * on the caregiver's Home instead.
 */
let requested = false

export function requestDemoAdmin(): void {
  requested = true
}

export function takeDemoAdminRequest(): boolean {
  const was = requested
  requested = false
  return was
}
