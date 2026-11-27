import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

export default function AdminTirzepatideLp() {
  const utils = trpc.useUtils();
  const config = trpc.tirzepatideLp.getShippingConfig.useQuery();
  const orders = trpc.tirzepatideLp.getOrders.useQuery();
  const [draft, setDraft] = useState<string>("");
  const [testRequest] = useState(() => crypto.randomUUID());
  const [notice, setNotice] = useState("");
  const update = trpc.tirzepatideLp.updateShippingConfig.useMutation({
    onSuccess: () => { setDraft(""); setNotice("Routing configuration saved. Existing paid quotes are unchanged."); void utils.tirzepatideLp.getShippingConfig.invalidate(); },
    onError: () => setNotice("Configuration was not saved. Check the JSON and try again."),
  });
  const resend = trpc.tirzepatideLp.resendKeragon.useMutation({
    onSuccess: () => { setNotice("Failed deliveries queued for retry; successful events were not resent."); void utils.tirzepatideLp.getOrders.invalidate(); },
    onError: () => setNotice("Resend is unavailable. Please refresh the order list."),
  });
  const tests = trpc.tirzepatideLp.sendTestEvents.useMutation({
    onSuccess: () => setNotice("Dummy event sends completed. Review the status codes below."),
    onError: () => setNotice("The dummy sends could not be completed. No real payment was made."),
  });
  const demo = trpc.tirzepatideLp.issueDemoLink.useMutation({
    onSuccess: () => setNotice("Secret demo link generated. This walkthrough makes no payment or external clinical submission."),
    onError: () => setNotice("A secret demo link could not be generated. Administrator access is required."),
  });
  const demoUrl = () => demo.data ? `${window.location.origin}/Tirzepatide-LP?demo=${encodeURIComponent(demo.data.token)}` : "";
  return <section className="bg-white rounded-xl border border-gray-200 p-6 space-y-6" data-hj-suppress>
    <div><h2 className="text-xl font-bold text-gray-900">Tirzepatide LP — shipping and delivery</h2>
      <p className="text-sm text-gray-600">Only ACTIVE pharmacy licenses qualify. Priority: HoustonRx → Promise → West Egg. Pharmacy names are never shown in the patient checkout.</p>
      <p className="text-sm mt-2">Last updated: {config.data?.last_updated ? new Date(config.data.last_updated).toLocaleString() : "Loading…"}</p>
    </div>
    {config.data && <div className="overflow-x-auto"><table className="w-full text-sm text-left"><thead><tr><th className="p-2">Shipping state</th>{config.data.priority.map(p => <th className="p-2" key={p}>{p}</th>)}</tr></thead>
      <tbody>{Object.entries(config.data.routing).map(([state, routes]) => <tr key={state} className="border-t"><th className="p-2 font-medium">{state}</th>{config.data!.priority.map(p => <td className="p-2" key={p}>{routes[p]}</td>)}</tr>)}</tbody></table></div>}
    <div><label htmlFor="tirz-routing-json" className="block text-sm font-semibold mb-2">Edit routing statuses, shipping fees and plan shipment/vial counts</label>
      <p className="text-sm text-gray-600 mb-2">The JSON file supplies defaults. Admin changes are saved durably in the database, not in temporary container files. The 3-Month default is provisional: one shipment with three vials.</p>
      <textarea id="tirz-routing-json" className="w-full min-h-72 font-mono text-xs border border-gray-300 rounded-lg p-3" value={draft || (config.data ? JSON.stringify(config.data, null, 2) : "")} onChange={e => setDraft(e.target.value)} />
      <Button disabled={!draft || update.isPending} onClick={() => { try { update.mutate({config: JSON.parse(draft)}); } catch { setNotice("The JSON is invalid. No changes were saved."); } }}>Save routing configuration</Button>
    </div>
    <div><h3 className="font-semibold mb-2">Orders</h3><Button variant="outline" onClick={() => void orders.refetch()}>Refresh orders</Button>
      <div className="overflow-x-auto mt-3"><table className="w-full text-sm text-left"><thead><tr><th className="p-2">Order</th><th className="p-2">Contact</th><th className="p-2">Plan / amount</th><th className="p-2">Route</th><th className="p-2">Status</th><th className="p-2">Delivery</th></tr></thead>
        <tbody>{orders.data?.map(order => <tr key={order.order_id} className="border-t"><td className="p-2 font-mono text-xs">{order.order_id}</td><td className="p-2">{order.name}<br/>{order.email}</td><td className="p-2">{order.plan}<br/>${order.amount}</td><td className="p-2">{order.pharmacy_route || "—"}</td><td className="p-2">{order.status}{order.is_test ? " · Sandbox/test" : ""}</td><td className="p-2">{order.keragon_failed ? <Button disabled={resend.isPending} onClick={() => resend.mutate({order_id: order.order_id})}>Resend to Keragon</Button> : order.delivery_status}</td></tr>)}</tbody></table></div>
    </div>
    <div><h3 className="font-semibold">Field-mapping samples</h3><p className="text-sm text-gray-600 mb-3">One dummy paid event and one dummy completed-medical-file event. No payment is created. Repeated clicks with this request do not resend successful samples.</p>
      <Button disabled={tests.isPending || !!tests.data} onClick={() => tests.mutate({request_id: testRequest})}>Send test Keragon events</Button>
      {tests.data && <pre className="mt-3 whitespace-pre-wrap break-words text-xs bg-gray-50 rounded-lg p-3">{JSON.stringify(tests.data, null, 2)}</pre>}
    </div>
    <div><h3 className="font-semibold">Private demo walkthrough</h3>
      <p className="text-sm text-gray-600 mb-3">Fully prefilled dummy data and simulated checkout. Shipping calculations remain active. No PayPal transaction, Keragon/Cerbo, GHL, Spruce, Meta or Hotjar sends. Keep the secret link private.</p>
      <Button disabled={demo.isPending} onClick={() => demo.mutate()}>Generate secret demo link</Button>
      {demo.data && <div className="flex flex-wrap gap-2 mt-3">
        <Button variant="outline" onClick={() => window.open(demoUrl(), "_blank", "noopener,noreferrer")}>Open demo walkthrough</Button>
        <Button variant="outline" onClick={() => void navigator.clipboard.writeText(demoUrl()).then(() => setNotice("Secret demo link copied."), () => setNotice("Clipboard is unavailable. Use Open demo walkthrough."))}>Copy secret demo link</Button>
        <p className="w-full text-xs text-gray-600">Expires {new Date(demo.data.expires_at).toLocaleString()}. The live domain requires this checkpoint to be published first.</p>
      </div>}
    </div>
    {notice && <p role="status" className="text-sm font-medium text-gray-800">{notice}</p>}
  </section>;
}
