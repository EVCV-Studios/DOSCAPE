import Capacitor
import UIKit

/// The game's screen: Capacitor's web view, with our own plugins registered.
class ViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        // Our own plugins (Capacitor finds the npm ones by itself).
        bridge?.registerPluginInstance(StoreBillingPlugin())
    }
}
