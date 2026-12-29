import { getStore } from '@netlify/blobs'
import { reviewRequest } from '../review-request.js'

export const config = { path: '/api/*' }

export default async function reviewer(request: Request) {
  const snapshots = getStore({ name: 'review-sessions', consistency: 'strong' })
  return reviewRequest(request, {
    load: (key) => snapshots.getWithMetadata(key, { type: 'arrayBuffer' }),
    save: async (key, data, etag) => {
      const result = await snapshots.set(key, data, etag ? { onlyIfMatch: etag } : { onlyIfNew: true })
      return result.modified
    },
  })
}
