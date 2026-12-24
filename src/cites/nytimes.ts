import { getQueryParam, isAnyOf } from 'trousse'
import type { WidgetResolver } from '../types.js'
import { buildCite } from '../utils/cites.js'
import { attr } from '../utils/dom.js'
import { readCarrierUrlOnHosts, resolveNestedUrl } from '../utils/widgets.js'

const provider = 'nytimes'

const hosts = ['nytimes.com']
const cardPath = '/svc/oembed/html/'

// The Times' oEmbed answer: an iframe of its own article card, a link card and not a player.
// The card is a headline, byline, date and summary linking to the article. WordPress emits it
// for a pasted article link, and the snippet states the headline in the iframe's title.
export const nytimesCiteResolver: WidgetResolver = {
  step: 'block',
  kind: 'cite',
  selector: 'iframe[src]',
  extract: (element, context) => {
    const card = readCarrierUrlOnHosts(element, hosts, context)

    if (!card || !isAnyOf(card.pathname, cardPath)) {
      return
    }

    return buildCite({
      provider,
      // The card answers 404 for any url outside nytimes.com (checked 2026-09-07), so a host check
      // here would turn a card the reader can still open into an empty frame.
      url: resolveNestedUrl(getQueryParam(card, 'url'), card, context),
      title: attr(element, 'title'),
    })
  },
}
