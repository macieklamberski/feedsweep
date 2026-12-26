import { getQueryParam } from 'trousse'
import type { DomTransform } from '../../types.js'
import { readCarrierUrlOnHosts, resolveNestedUrl } from '../../utils/widgets.js'

const wrapperHosts = ['wpcomwidgets.com']

// WordPress.com's frame around a Flash embed its post filter took out, which serves only a "No
// hotlinking please." page. Its query holds the player: the swf in `src`, its configuration in
// `flashvars` and its box in `width` and `height`.
export const unwrapWpcomWidgetFrames: DomTransform = (context) => {
  return (document) => {
    for (const iframe of document.querySelectorAll('iframe[src]')) {
      const wrapper = readCarrierUrlOnHosts(iframe, wrapperHosts, context)

      if (!wrapper) {
        continue
      }

      const src = resolveNestedUrl(getQueryParam(wrapper, 'src'), wrapper, context)

      if (!src) {
        continue
      }

      const flashvars = getQueryParam(wrapper, 'flashvars')
      const attributes = {
        src,
        flashvars,
        width: getQueryParam(wrapper, 'width'),
        height: getQueryParam(wrapper, 'height'),
        type: 'application/x-shockwave-flash',
      }
      const embed = document.createElement('embed')

      for (const [name, value] of Object.entries(attributes)) {
        if (value) {
          embed.setAttribute(name, value)
        }
      }

      // In place, so a wrapper a resolver reads around the player, such as SlideShare's
      // `__ss_{id}` div, still holds it.
      iframe.replaceWith(embed)
    }
  }
}
