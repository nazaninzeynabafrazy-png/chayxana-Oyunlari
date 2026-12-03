package com.chayxana.oyunlari

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import ir.cafebazaar.poolakey.Connection
import ir.cafebazaar.poolakey.Payment
import ir.cafebazaar.poolakey.config.PaymentConfiguration
import ir.cafebazaar.poolakey.config.SecurityCheck
import ir.cafebazaar.poolakey.request.PurchaseRequest

/*
 * Bridge between the game (JavaScript) and the Bazaar payment library (Poolakey).
 * The game sends its RSA public key with every call; Poolakey checks every purchase signature with it.
 * Each call connects to the Bazaar app, does its job and disconnects.
 * Errors: "bazaar_unavailable" (Bazaar app missing or old), "cancelled" (player cancelled), others are failures.
 */
@CapacitorPlugin(name = "BazaarPay")
class BazaarPayPlugin : Plugin() {

    private fun newPayment(key: String?): Payment {
        val check: SecurityCheck =
            if (key.isNullOrEmpty()) SecurityCheck.Disable else SecurityCheck.Enable(rsaPublicKey = key)
        return Payment(context = context, config = PaymentConfiguration(localSecurityCheck = check))
    }

    private fun item(productId: String?, orderId: String?, token: String?): JSObject {
        val o = JSObject()
        o.put("productId", productId ?: "")
        o.put("orderId", orderId ?: "")
        o.put("purchaseToken", token ?: "")
        o.put("purchaseState", 0)
        return o
    }

    /* Connect (on the main thread), run the job, the job must call end() when it is finished. */
    private fun withBazaar(call: PluginCall, block: (Payment, () -> Unit) -> Unit) {
        val key = call.getString("rsaKey")
        if (key.isNullOrEmpty()) { call.reject("no_key"); return }
        activity.runOnUiThread {
            val payment = newPayment(key)
            var connection: Connection? = null
            val end: () -> Unit = { try { connection?.disconnect() } catch (e: Exception) { } }
            connection = payment.connect {
                connectionSucceed {
                    try { block(payment, end) } catch (e: Exception) { call.reject("error: " + e.message); end() }
                }
                connectionFailed { call.reject("bazaar_unavailable") }
                disconnected { }
            }
        }
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        activity.runOnUiThread {
            val payment = newPayment(null)
            var connection: Connection? = null
            var done = false
            connection = payment.connect {
                connectionSucceed {
                    if (!done) {
                        done = true
                        val o = JSObject(); o.put("available", true); call.resolve(o)
                        try { connection?.disconnect() } catch (e: Exception) { }
                    }
                }
                connectionFailed {
                    if (!done) { done = true; val o = JSObject(); o.put("available", false); call.resolve(o) }
                }
                disconnected { }
            }
        }
    }

    @PluginMethod
    fun purchase(call: PluginCall) {
        val id = call.getString("productId")
        if (id.isNullOrEmpty()) { call.reject("no_product"); return }
        val subs = call.getString("type") == "subs"
        withBazaar(call) { payment, end ->
            val request = PurchaseRequest(productId = id, payload = call.getString("payload") ?: "")
            val registry = activity.activityResultRegistry
            if (subs) {
                payment.subscribeProduct(registry = registry, request = request) {
                    purchaseFlowBegan { }
                    failedToBeginFlow { t -> call.reject("flow_failed: " + t.message); end() }
                    purchaseSucceed { p -> call.resolve(item(p.productId, p.orderId, p.purchaseToken)); end() }
                    purchaseCanceled { call.reject("cancelled"); end() }
                    purchaseFailed { t -> call.reject("failed: " + t.message); end() }
                }
            } else {
                payment.purchaseProduct(registry = registry, request = request) {
                    purchaseFlowBegan { }
                    failedToBeginFlow { t -> call.reject("flow_failed: " + t.message); end() }
                    purchaseSucceed { p -> call.resolve(item(p.productId, p.orderId, p.purchaseToken)); end() }
                    purchaseCanceled { call.reject("cancelled"); end() }
                    purchaseFailed { t -> call.reject("failed: " + t.message); end() }
                }
            }
        }
    }

    @PluginMethod
    fun consume(call: PluginCall) {
        val token = call.getString("purchaseToken")
        if (token.isNullOrEmpty()) { call.reject("no_token"); return }
        withBazaar(call) { payment, end ->
            payment.consumeProduct(purchaseToken = token) {
                consumeSucceed { call.resolve(); end() }
                consumeFailed { call.reject("consume_failed"); end() }
            }
        }
    }

    @PluginMethod
    fun getPurchases(call: PluginCall) {
        withBazaar(call) { payment, end ->
            payment.getPurchasedProducts {
                querySucceed { list ->
                    val arr = JSArray()
                    list.forEach { arr.put(item(it.productId, it.orderId, it.purchaseToken)) }
                    val o = JSObject(); o.put("items", arr); call.resolve(o); end()
                }
                queryFailed { call.reject("query_failed"); end() }
            }
        }
    }

    @PluginMethod
    fun getSubscriptions(call: PluginCall) {
        withBazaar(call) { payment, end ->
            payment.getSubscribedProducts {
                querySucceed { list ->
                    val arr = JSArray()
                    list.forEach { arr.put(item(it.productId, it.orderId, it.purchaseToken)) }
                    val o = JSObject(); o.put("items", arr); call.resolve(o); end()
                }
                queryFailed { call.reject("query_failed"); end() }
            }
        }
    }
}
