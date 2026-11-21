import { useParams, useSearchParams } from 'react-router-dom'

import BeoPrint from './BeoPrint'

/** Public read-only BEO view opened from a "Share Link". No sign-in, no editing. */
export default function BeoShare() {
  const { id } = useParams()
  const [sp] = useSearchParams()
  if (!id) return null
  return <BeoPrint docId={id} forceHide={sp.get('hide') === '1'} />
}
