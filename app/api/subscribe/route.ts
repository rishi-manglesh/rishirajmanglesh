import { NextRequest, NextResponse } from 'next/server'
import { sanitizeLeadAttribution, type LeadAttribution } from '@/lib/lead-source'

/**
 * Where the lead came from, as HubSpot contact properties. These custom
 * properties must exist in HubSpot; if one does not, the contact is still
 * created without them (see createContact).
 */
function leadSourceProperties(attribution: LeadAttribution): Record<string, string> {
  const mapping: Array<[keyof LeadAttribution, string]> = [
    ['landing_page', 'lead_landing_page'],
    ['page_uri', 'lead_last_page'],
    ['referrer', 'lead_referrer'],
    ['utm_source', 'utm_source'],
    ['utm_medium', 'utm_medium'],
    ['utm_campaign', 'utm_campaign'],
    ['utm_content', 'utm_content'],
    ['utm_term', 'utm_term'],
  ]
  const properties: Record<string, string> = {}
  for (const [key, property] of mapping) {
    const value = attribution[key]
    if (value) properties[property] = value
  }
  return properties
}

/** HubSpot's error category, never the body itself: it can echo submitted values. */
function errorCategory(text: string): string {
  try {
    return String(JSON.parse(text)?.category ?? 'unknown')
  } catch {
    return 'unknown'
  }
}

/**
 * Creates the contact with the lead-source properties. If HubSpot rejects the
 * request with a 400 that names one of them (most likely a property not
 * created in the portal yet), sends once more without them, so a missing
 * property never loses a lead. Logs only property names, never values.
 */
async function createContact(
  token: string,
  baseProperties: Record<string, string>,
  leadProperties: Record<string, string>,
): Promise<{ status: number; ok: boolean; text: string }> {
  const send = async (lead: Record<string, string>) => {
    const res = await fetch('https://api.hubapi.com/crm/v3/objects/contacts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ properties: { ...baseProperties, ...lead } }),
    })
    return { status: res.status, ok: res.ok, text: await res.text() }
  }

  const first = await send(leadProperties)
  if (first.status !== 400) return first
  const rejected = Object.keys(leadProperties).filter(name => first.text.includes(name))
  if (rejected.length === 0) return first
  console.warn('HubSpot rejected lead-source properties, resending without them:', rejected.join(', '))
  return send({})
}

export async function POST(req: NextRequest) {
  const { email, firstName, attribution } = await req.json()

  if (!email || !email.includes('@')) {
    return NextResponse.json({ error: 'Valid email required' }, { status: 400 })
  }

  const token = process.env.HUBSPOT_ACCESS_TOKEN

  if (token) {
    try {
      const res = await createContact(
        token,
        {
          email,
          firstname: firstName ?? '',
          lead_source: 'book_sample_download',
          hs_lead_status: 'NEW',
        },
        leadSourceProperties(sanitizeLeadAttribution(attribution)),
      )

      // 409 = contact already exists — still grant access
      if (!res.ok && res.status !== 409) {
        console.error('HubSpot error', res.status, errorCategory(res.text))
      }
    } catch (err) {
      console.error('HubSpot request failed', err instanceof Error ? err.name : 'unknown')
    }
  }

  // Always succeed — never block the user due to CRM errors
  return NextResponse.json({ success: true })
}
