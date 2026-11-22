import ExpoModulesCore
import UIKit

/**
 * Tells UIKit — and therefore SwiftUI — which way the app reads.
 *
 * React Native's new architecture lays its own views out right-to-left from
 * I18nManager, but it never sets `semanticContentAttribute` on them, so the
 * platform's own chrome never learns the app is in Arabic: the native tab bar
 * keeps its left-to-right order, SwiftUI controls and SF Symbols don't mirror.
 * Setting the appearance proxy makes every UIKit/SwiftUI view created from
 * here on inherit the direction. JS calls `setRTL` as the bundle starts
 * (lib/locale.ts), before any native view is mounted, on every launch and
 * every reload.
 */
public class PreveletRTLModule: Module {
  public func definition() -> ModuleDefinition {
    Name("PreveletRTL")

    Function("setRTL") { (rtl: Bool) in
      // Queued on the main thread ahead of the first mount, so the tab bar
      // and every native control are created already mirrored.
      DispatchQueue.main.async { PreveletRTLModule.apply(rtl) }
    }
  }

  static func apply(_ rtl: Bool) {
    let attribute: UISemanticContentAttribute = rtl ? .forceRightToLeft : .forceLeftToRight
    UIView.appearance().semanticContentAttribute = attribute
    // The tab bar keeps the same order in both languages (founder, 18 Nov 2026:
    // "the order of the icons shouldn't change when switched to Arabic").
    UITabBar.appearance().semanticContentAttribute = .forceLeftToRight
    UINavigationBar.appearance().semanticContentAttribute = attribute
    UISearchBar.appearance().semanticContentAttribute = attribute
    UISegmentedControl.appearance().semanticContentAttribute = attribute
    // Windows that already exist (the key window survives a JS reload).
    for scene in UIApplication.shared.connectedScenes {
      guard let windowScene = scene as? UIWindowScene else { continue }
      for window in windowScene.windows {
        window.semanticContentAttribute = attribute
      }
    }
  }
}
