import Foundation
import Capacitor
import StoreKit

/// The game's web view, with BayFlyer's own native plugins registered.
class BayFlyerViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TipJarPlugin())
    }
}

/// "Support BayFlyer": one-time tips as consumable in-app purchases (StoreKit 2).
/// JS: `TipJar.getProducts({ ids })` -> { products: [{ id, title, description, price }] },
///     `TipJar.purchase({ id })` -> { status: "success" | "cancelled" | "pending" | "unverified" }.
@objc(TipJarPlugin)
public class TipJarPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "TipJarPlugin"
    public let jsName = "TipJar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
    ]

    private var products: [String: Product] = [:]
    private var updates: Task<Void, Never>?

    override public func load() {
        #if DEBUG
        // Development builds: report whether the tips load (local StoreKit configuration or sandbox).
        Task {
            let found = (try? await Product.products(for: [
                "com.chengjianglong.bayflyer.tip.small",
                "com.chengjianglong.bayflyer.tip.medium",
                "com.chengjianglong.bayflyer.tip.large",
            ])) ?? []
            print("BayFlyer TipJar: \(found.count) tips available: \(found.map { "\($0.displayName) \($0.displayPrice)" })")
        }
        #endif
        // Finish transactions that complete outside a purchase call (e.g. Ask to Buy, interrupted purchases).
        updates = Task.detached {
            for await result in Transaction.updates {
                if case .verified(let transaction) = result {
                    await transaction.finish()
                }
            }
        }
    }

    deinit {
        updates?.cancel()
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        let ids = call.getArray("ids", String.self) ?? []
        Task {
            do {
                let found = try await Product.products(for: ids).sorted { $0.price < $1.price }
                var list: [[String: Any]] = []
                for product in found {
                    self.products[product.id] = product
                    list.append([
                        "id": product.id,
                        "title": product.displayName,
                        "description": product.description,
                        "price": product.displayPrice,
                    ])
                }
                call.resolve(["products": list])
            } catch {
                call.reject("Could not load tips: \(error.localizedDescription)")
            }
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else {
            call.reject("Missing product id")
            return
        }
        Task {
            do {
                var product = self.products[id]
                if product == nil {
                    product = try await Product.products(for: [id]).first
                }
                guard let product = product else {
                    call.reject("This tip isn't available right now")
                    return
                }
                switch try await product.purchase() {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        await transaction.finish()
                        call.resolve(["status": "success"])
                    case .unverified(let transaction, _):
                        await transaction.finish()
                        call.resolve(["status": "unverified"])
                    }
                case .userCancelled:
                    call.resolve(["status": "cancelled"])
                case .pending:
                    call.resolve(["status": "pending"])
                @unknown default:
                    call.resolve(["status": "cancelled"])
                }
            } catch {
                call.reject("Purchase failed: \(error.localizedDescription)")
            }
        }
    }
}
