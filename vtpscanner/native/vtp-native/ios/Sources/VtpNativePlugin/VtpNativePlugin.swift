import Capacitor
import Foundation
import MessageUI
import UniformTypeIdentifiers

@objc(VtpNativePlugin)
public class VtpNativePlugin: CAPPlugin, CAPBridgedPlugin, MFMailComposeViewControllerDelegate {
    public let identifier = "VtpNativePlugin"
    public let jsName = "VtpNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "composeEmail", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?

    @objc func composeEmail(_ call: CAPPluginCall) {
        let subject = call.getString("subject") ?? ""
        let body = call.getString("body") ?? ""
        let files = (call.getArray("files") ?? []).compactMap { $0 as? String }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            guard MFMailComposeViewController.canSendMail() else {
                call.resolve(["opened": false])
                return
            }
            let mail = MFMailComposeViewController()
            mail.mailComposeDelegate = self
            mail.setSubject(subject)
            mail.setMessageBody(body, isHTML: false)
            for path in files {
                guard let url = URL(string: path), let data = try? Data(contentsOf: url) else {
                    call.reject("Không đọc được file đính kèm")
                    return
                }
                let mime = UTType(filenameExtension: url.pathExtension)?.preferredMIMEType
                    ?? "application/octet-stream"
                mail.addAttachmentData(data, mimeType: mime, fileName: url.lastPathComponent)
            }
            self.pendingCall = call
            self.bridge?.viewController?.present(mail, animated: true)
        }
    }

    public func mailComposeController(
        _ controller: MFMailComposeViewController,
        didFinishWith result: MFMailComposeResult,
        error: Error?
    ) {
        controller.dismiss(animated: true)
        pendingCall?.resolve(["opened": true, "sent": result == .sent])
        pendingCall = nil
    }
}
