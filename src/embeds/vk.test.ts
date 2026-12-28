import { describe, expect, it } from 'bun:test'
import { tidyContent } from '../tidy.js'
import type { EmbedResolverResult } from '../types.js'
import { describeForEachParser, html, resolverExtractor } from '../utils/tests.js'
import {
  isVkReady,
  readVkHeight,
  vkIframeEmbedResolver,
  vkRenderHint,
  vkResolveEmbed,
  vkWidgetEmbedResolver,
} from './vk.js'

describe('vkResolveEmbed', () => {
  describe('happy paths', () => {
    it('should carry the owner and the video as one id', () => {
      const value = 'https://vkvideo.ru/video_ext.php?oid=-214899652&id=456246970&hd=1'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-214899652_456246970',
        src: 'https://vk.ru/video_ext.php?oid=-214899652&id=456246970',
        url: 'https://vkvideo.ru/video-214899652_456246970',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should keep the hash in the player alone and drop the rest', () => {
      const value =
        'https://vkvideo.ru/video_ext.php?oid=-53159866&id=456240593&hash=622100e5918230de&hd=2'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-53159866_456240593',
        src: 'https://vk.ru/video_ext.php?oid=-53159866&id=456240593&hash=622100e5918230de',
        url: 'https://vkvideo.ru/video-53159866_456240593',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should keep a start position in the player as written', () => {
      const value =
        'https://vkvideo.ru/video_ext.php?oid=-227210256&id=456239068&hash=84252005194333bb&hd=2&t=14s'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-227210256_456239068',
        src: 'https://vk.ru/video_ext.php?oid=-227210256&id=456239068&hash=84252005194333bb&t=14s',
        url: 'https://vkvideo.ru/video-227210256_456239068',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should keep a start position in seconds as written', () => {
      const value = 'https://vk.com/video_ext.php?oid=237504171&id=456239204&hd=2&t=485'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '237504171_456239204',
        src: 'https://vk.ru/video_ext.php?oid=237504171&id=456239204&t=485',
        url: 'https://vkvideo.ru/video237504171_456239204',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should mint the video_embed route onto the player', () => {
      const value = 'https://vk.com/video_embed?oid=-206078025&id=456239342'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-206078025_456239342',
        src: 'https://vk.ru/video_ext.php?oid=-206078025&id=456239342',
        url: 'https://vkvideo.ru/video-206078025_456239342',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should open a clip on the clip page', () => {
      const value = 'https://vk.com/clip_ext.php?oid=-29605110&id=456249286'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-29605110_456249286',
        src: 'https://vk.ru/clip_ext.php?oid=-29605110&id=456249286',
        url: 'https://vkvideo.ru/clip-29605110_456249286',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })

    it("should mint a video's page onto its player", () => {
      const value = 'https://vk.com/video-1_2'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-1_2',
        src: 'https://vk.ru/video_ext.php?oid=-1&id=2',
        url: 'https://vkvideo.ru/video-1_2',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })

    it("should drop the query of a video's page", () => {
      const value = 'https://vk.com/video-42258342_456239658?list=729f142272f3de38ec'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-42258342_456239658',
        src: 'https://vk.ru/video_ext.php?oid=-42258342&id=456239658',
        url: 'https://vkvideo.ru/video-42258342_456239658',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })

    it("should carry a start position from a video's page onto the player", () => {
      const value = 'https://vkvideo.ru/video-42258342_456239658?list=729f142272f3de38ec&t=1m30s'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-42258342_456239658',
        src: 'https://vk.ru/video_ext.php?oid=-42258342&id=456239658&t=1m30s',
        url: 'https://vkvideo.ru/video-42258342_456239658',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore a wall post', () => {
      const value = 'https://vk.com/wall534385176_47599'

      expect(vkResolveEmbed(new URL(value))).toBeUndefined()
    })

    it("should ignore a community's video list", () => {
      const value = 'https://vk.com/videos-214240511'

      expect(vkResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should ignore a video page under another path', () => {
      const value = 'https://vk.com/x/video-214240511_456239169'

      expect(vkResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should ignore a path past the video page', () => {
      const value = 'https://vk.com/video-214240511_456239169/extra'

      expect(vkResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should ignore a path that is not a player', () => {
      const value = 'https://vk.com/al_video.php?oid=1&id=2'

      expect(vkResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should ignore a player naming no video', () => {
      const value = 'https://vk.com/video_ext.php?oid=-1'

      expect(vkResolveEmbed(new URL(value))).toBeUndefined()
    })

    it('should use a malformed owner id as written, even if the player answers an error', () => {
      const value = 'https://vk.com/video_ext.php?oid=../1&id=2'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '../1_2',
        src: 'https://vk.ru/video_ext.php?oid=../1&id=2',
        url: 'https://vkvideo.ru/video..%2F1_2',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })

    it('should use a malformed video id as written, even if the player answers an error', () => {
      const value = 'https://vk.com/video_ext.php?oid=-1&id=../2'
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-1_../2',
        src: 'https://vk.ru/video_ext.php?oid=-1&id=../2',
        url: 'https://vkvideo.ru/video-1_..%2F2',
        ratio: '16/9',
      }

      expect(vkResolveEmbed(new URL(value))).toEqual(expected)
    })
  })
})

describeForEachParser('vkIframeEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, vkIframeEmbedResolver)

  describe('happy paths', () => {
    it('should mint the player on the vkvideo.ru host onto vk.ru', async () => {
      const value = html`
        <iframe
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowfullscreen="1"
          frameborder="0"
          height="360"
          src="https://vkvideo.ru/video_ext.php?oid=123281235&amp;id=456239021&amp;hash=723fea439e88f0ae"
          width="640"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '123281235_456239021',
        src: 'https://vk.ru/video_ext.php?oid=123281235&id=456239021&hash=723fea439e88f0ae',
        url: 'https://vkvideo.ru/video123281235_456239021',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should mint the player on the vk.com host onto vk.ru', async () => {
      const value = html`
        <iframe
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowfullscreen="1"
          frameborder="0"
          height="360"
          src="https://vk.com/video_ext.php?oid=444168992&id=456241377&hash=fff86ef53c5f9a77"
          width="640"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '444168992_456241377',
        src: 'https://vk.ru/video_ext.php?oid=444168992&id=456241377&hash=fff86ef53c5f9a77',
        url: 'https://vkvideo.ru/video444168992_456241377',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep the player on the vk.ru host', async () => {
      const value = html`
        <iframe
          src="https://vk.ru/video_ext.php?oid=-65529261&id=456240001"
          width="640"
          height="360"
          frameborder="0"
          allowfullscreen
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '-65529261_456240001',
        src: 'https://vk.ru/video_ext.php?oid=-65529261&id=456240001',
        url: 'https://vkvideo.ru/video-65529261_456240001',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should mint the player on the vkontakte.ru host onto vk.ru', async () => {
      const value = html`
        <iframe
          src="http://vkontakte.ru/video_ext.php?oid=25582471&id=136966218&hash=482381d766b9995d"
          width="607"
          height="360"
          frameborder="0"
        ></iframe>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: '25582471_136966218',
        src: 'https://vk.ru/video_ext.php?oid=25582471&id=136966218&hash=482381d766b9995d',
        url: 'https://vkvideo.ru/video25582471_136966218',
        ratio: '16/9',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it('should ignore a foreign host serving the player path', async () => {
      const value = '<iframe src="https://evil.test/video_ext.php?oid=-1&id=2"></iframe>'

      expect(await extract(value)).toBeUndefined()
    })
  })
})

describeForEachParser('vkWidgetEmbedResolver', (parseHtml) => {
  const extract = resolverExtractor(parseHtml, vkWidgetEmbedResolver)

  describe('happy paths', () => {
    it('should mint the post widget from the call beside the div', async () => {
      const value = html`
        <div id="vk_post_-211296925_60"></div>
        <script
          type="text/javascript"
          src="https://vk.com/js/api/openapi.js?169"
        ></script>
        <script type="text/javascript">
          (function() {
            VK.Widgets.Post("vk_post_-211296925_60", -211296925, 60, 'bVYhst3km4JT6iZGIjNrIdnZCDT1', {width: 1200});
          }());
        </script>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'wall-211296925_60',
        src: 'https://vk.ru/widget_post.php?owner_id=-211296925&post_id=60&hash=bVYhst3km4JT6iZGIjNrIdnZCDT1',
        url: 'https://vk.ru/wall-211296925_60',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should match the call to a div whose id carries a trailing space', async () => {
      const value = html`
        <div id="vk_post_-211296925_60 "></div>
        <script type="text/javascript">
          VK.Widgets.Post("vk_post_-211296925_60", -211296925, 60, 'bVYhst3km4JT6iZGIjNrIdnZCDT1');
        </script>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'wall-211296925_60',
        src: 'https://vk.ru/widget_post.php?owner_id=-211296925&post_id=60&hash=bVYhst3km4JT6iZGIjNrIdnZCDT1',
        url: 'https://vk.ru/wall-211296925_60',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the call from a paragraph after the div', async () => {
      const value = html`
        <div id="vk_post_-62353676_2228"></div>
        <p>
          <script
            type="text/javascript"
            src="https://vk.com/js/api/openapi.js?173"
          ></script><br />
          <script type="text/javascript">
            (function() {
              VK.Widgets.Post("vk_post_-62353676_2228", -62353676, 2228, 'pcjw5YUMJw1VBtdRfSPxm8qBgrs');
            }());
          </script>
        </p>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'wall-62353676_2228',
        src: 'https://vk.ru/widget_post.php?owner_id=-62353676&post_id=2228&hash=pcjw5YUMJw1VBtdRfSPxm8qBgrs',
        url: 'https://vk.ru/wall-62353676_2228',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read a hash in double quotes', async () => {
      const value = html`
        <div id="vk_post_-227282754_915"></div>
        <script type="text/javascript">
          VK.Widgets.Post("vk_post_-227282754_915", -227282754, 915, "FFNod1QikYf6iVgRAOsZqnZkD6I");
        </script>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'wall-227282754_915',
        src: 'https://vk.ru/widget_post.php?owner_id=-227282754&post_id=915&hash=FFNod1QikYf6iVgRAOsZqnZkD6I',
        url: 'https://vk.ru/wall-227282754_915',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should mint the playlist widget with no page url', async () => {
      const value = html`
        <div id='vk_playlist_-113047006_85410764'></div>
        <p><script type="text/javascript">   VK.Widgets.Playlist('vk_playlist_-113047006_85410764', -113047006, 85410764, 'c2c936956e79205795');</script></p>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'audio_playlist-113047006_85410764',
        src: 'https://vk.ru/widget_playlist.php?oid=-113047006&pid=85410764&hash=c2c936956e79205795',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should mint the podcast widget from its episode with no page url', async () => {
      const value = html`
        <div id="vk_podcast_-136292562_456240468"></div>
        <script
          type="text/javascript"
          src="https://vk.com/js/api/openapi.js?173"
        ></script>
        <script type="text/javascript">
          (function() {
            VK.Widgets.Podcast("vk_podcast_-136292562_456240468", "-136292562_456240468", 'b51ba7de0bf5661ab1');
          })();
        </script>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'podcast-136292562_456240468',
        src: 'https://vk.ru/widget_podcast.php?episode=-136292562_456240468',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should mint the poll widget from the poll its call names', async () => {
      const value = html`
        <div id="vk_poll">&nbsp;</div>
        <script type="text/javascript">
          VK.Widgets.Poll("vk_poll", {}, "457398901_cb701bff78497d0d33");
        </script>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'widget_poll457398901_cb701bff78497d0d33',
        src: 'https://vk.ru/al_widget_poll.php?poll_id=457398901_cb701bff78497d0d33',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should read the poll past the options its call sets', async () => {
      const value = html`
        <div id="vk_poll"></div>
        <script type="text/javascript">
          VK.Widgets.Poll("vk_poll", {width: 300}, "77166200_bf5be0f785d3b41854");
        </script>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'widget_poll77166200_bf5be0f785d3b41854',
        src: 'https://vk.ru/al_widget_poll.php?poll_id=77166200_bf5be0f785d3b41854',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should keep the app id a poll is scoped to', async () => {
      const value = html`
        <center>
          <script type="text/javascript">
            VK.init({apiId: 6265444, onlyWidgets: true});
          </script>
          <div id="vk_poll"></div>
          <script type="text/javascript">
            VK.Widgets.Poll("vk_poll", {width: "500"}, "279233795_821d0bb875ce1e1ece");
          </script>
        </center>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'widget_poll279233795_821d0bb875ce1e1ece',
        src: 'https://vk.ru/al_widget_poll.php?app=6265444&poll_id=279233795_821d0bb875ce1e1ece',
      }

      expect(await extract(value)).toEqual(expected)
    })

    it('should pick the call naming this div out of a script filling several', async () => {
      const value = html`
        <div id="vk_post_-29531123_1341">&nbsp;</div>
        <script type="text/javascript">
          (function() {
            if (!window.VK || !VK.Widgets || !VK.Widgets.Post || !VK.Widgets.Post('vk_post_-29531123_1340', -29531123, 1340, 'pS9tEkS7Ul0yJMdgUf8kQJ3Iel8')) setTimeout(arguments.callee, 50);
            if (!window.VK || !VK.Widgets || !VK.Widgets.Post || !VK.Widgets.Post('vk_post_-29531123_1341', -29531123, 1341, 'Rk0ZsLX3e8kWlJbfKt2v1HW9h0E')) setTimeout(arguments.callee, 50);
          }());
        </script>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'wall-29531123_1341',
        src: 'https://vk.ru/widget_post.php?owner_id=-29531123&post_id=1341&hash=Rk0ZsLX3e8kWlJbfKt2v1HW9h0E',
        url: 'https://vk.ru/wall-29531123_1341',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })

  describe('sad paths', () => {
    it("should leave a div that holds the post's text", async () => {
      const value = html`
        <div id="vk_post_-56385211_5564">
        <div id="wpost_head_wrap" class="wpost_head_wrap clear_fix">
        <div class="wpost_head_name">
        <div class="wpost_head_date"><span style="font-size: medium;">Мы приглашаем всех желающих к сотрудничеству и спонсорству c нашим сервисом "MSKTS.RU" — как крупных интернет ресурсов, так и обычных интернет юзеров! </span></div>
        </div>
        </div>
        <div class="wpost_post_body_wrap wide_wall_module wall_module ta_l">
        <div id="wpost_post_body">
        <div id="wpt-56385211_5564" class="wall_post_cont _wall_post_cont">
        <div class="wall_post_text"><br /><span style="font-size: medium;">Что мы вам можем предложить? </span><br /><span style="font-size: medium;">- Реферальную программу; </span><br /><span style="font-size: medium;">- Спонсорство в виде предоставления сервера Teamspeak3 и/или денежное спонсирование Ваших ивентов.</span><br /><br /><span style="font-size: medium;">Присылайте свои заявки в Сообщения сообщества - Рассмотрим каждую!</span></div>
        </div>
        </div>
        </div>
        </div>
        <span style="font-size: medium;">
        <script type="text/javascript">// <![CDATA[
          (function(d, s, id) { var js, fjs = d.getElementsByTagName(s)[0]; if (d.getElementById(id)) return; js = d.createElement(s); js.id = id; js.src = "//vk.com/js/api/openapi.js?154"; fjs.parentNode.insertBefore(js, fjs); }(document, 'script', 'vk_openapi_js'));
          (function() {
            if (!window.VK || !VK.Widgets || !VK.Widgets.Post || !VK.Widgets.Post("vk_post_-56385211_5564", -56385211, 5564, 'DOeSsUDkSyEp6ztv6fo0pFZe3qc')) setTimeout(arguments.callee, 50);
          }());
        // ]]></script>
        </span>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a div whose call the feed stripped', async () => {
      const value = html`
        <p>&nbsp;</p>
        <div id="vk_post_-35532545_6895">&nbsp;</div>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a call naming another div', async () => {
      const value = html`
        <div id="vk_post_-62353676_222"></div>
        <script type="text/javascript">
          VK.Widgets.Post("vk_post_-62353676_2228", -62353676, 2228, 'pcjw5YUMJw1VBtdRfSPxm8qBgrs');
        </script>
      `

      expect(await extract(value)).toBeUndefined()
    })

    it('should ignore a call to another widget', async () => {
      const value = html`
        <div id="vk_post_-62353676_2228"></div>
        <script type="text/javascript">
          VK.Widgets.Comments("vk_post_-62353676_2228", -62353676, 2228, 'pcjw5YUMJw1VBtdRfSPxm8qBgrs');
        </script>
      `

      expect(await extract(value)).toBeUndefined()
    })
  })

  describe('edge cases', () => {
    it('should pass an owner id through as written', async () => {
      const value = html`
        <div id="vk_post_-62353676_2228"></div>
        <script type="text/javascript">
          VK.Widgets.Post("vk_post_-62353676_2228", owner, 2228, 'pcjw5YUMJw1VBtdRfSPxm8qBgrs');
        </script>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'wallowner_2228',
        src: 'https://vk.ru/widget_post.php?owner_id=owner&post_id=2228&hash=pcjw5YUMJw1VBtdRfSPxm8qBgrs',
        url: 'https://vk.ru/wallowner_2228',
      }

      expect(await extract(value)).toEqual(expected)
    })

    // Each opening runs to no end, so every one of them could read on through the rest.
    const openCalls = [
      'VK.Widgets.Post("a',
      'VK.Widgets.Podcast("a',
      'VK.Widgets.Poll("a',
      'VK.Widgets.Poll("a",{',
      'VK.init({',
    ]

    it.each(openCalls)('should read a script repeating the unfinished call %s', async (call) => {
      const value = `<div id="vk_post_1"></div><script>${call.repeat(900000 / call.length)}</script>`

      expect(await extract(value)).toBeUndefined()
    })

    it('should drop an empty hash', async () => {
      const value = html`
        <div id="vk_playlist_-224301543_164"></div>
        <script type="text/javascript">
          VK.Widgets.Playlist("vk_playlist_-224301543_164", -224301543, 164, "", {});
        </script>
      `
      const expected: EmbedResolverResult = {
        provider: 'vk',
        id: 'audio_playlist-224301543_164',
        src: 'https://vk.ru/widget_playlist.php?oid=-224301543&pid=164',
      }

      expect(await extract(value)).toEqual(expected)
    })
  })
})

describe('isVkReady', () => {
  it('should accept the message the player posts once it has loaded', () => {
    const value = {
      videoId: '444168992_456241378',
      state: 'unstarted',
      volume: 1,
      muted: false,
      time: 0,
      duration: 2289,
      quality: 0,
      event: 'inited',
    }

    expect(isVkReady(value)).toBe(true)
  })

  it('should refuse another state message', () => {
    const value = {
      state: 'unstarted',
      volume: 1,
      muted: false,
      time: 0,
      duration: 2289,
      quality: 240,
      event: 'qualitychange',
    }

    expect(isVkReady(value)).toBe(false)
  })

  it('should refuse the event name posted as a string', () => {
    expect(isVkReady('inited')).toBe(false)
  })
})

describe('readVkHeight', () => {
  it('should read the height the widget frame posts', () => {
    const value = 'feeds:["resize",[314.03125]]'

    expect(readVkHeight(value)).toBe(314.03125)
  })

  it('should refuse the message that opens the channel', () => {
    expect(readVkHeight('feeds:["%init%"]')).toBeUndefined()
  })

  it('should refuse a message keyed for another frame', () => {
    expect(readVkHeight('ab123:["resize",[314.03125]]')).toBeUndefined()
  })

  it('should refuse a message that is not JSON after the key', () => {
    expect(readVkHeight('feeds:resize')).toBeUndefined()
  })

  it('should refuse a message posted as an object', () => {
    expect(readVkHeight({ height: 314 })).toBeUndefined()
  })

  it('should refuse a resize with no height', () => {
    expect(readVkHeight('feeds:["resize"]')).toBeUndefined()
  })

  it('should refuse a height of 0', () => {
    expect(readVkHeight('feeds:["resize",[0]]')).toBeUndefined()
  })

  it('should refuse a message for another method', () => {
    expect(readVkHeight('feeds:["resizeWidget",[500,314]]')).toBeUndefined()
  })

  it('should name the frame with the key the message carries', () => {
    expect(vkRenderHint.frameName).toBe('fXDfeeds')
  })
})

describeForEachParser('vk widgets through the pipeline', (parseHtml) => {
  const convert = (value: string) => {
    return tidyContent(value, { parseHtmlFn: parseHtml, baseUrl: 'https://example.com/post' })
  }

  it('should replace the div with the post widget and drop the loader and the call', async () => {
    const value = html`
      <p>Летний лагерь</p>
      <div id="vk_post_-211296925_60"></div>
      <script
        type="text/javascript"
        src="https://vk.com/js/api/openapi.js?169"
      ></script>
      <script type="text/javascript">
        (function() {
          VK.Widgets.Post("vk_post_-211296925_60", -211296925, 60, 'bVYhst3km4JT6iZGIjNrIdnZCDT1', {width: 1200});
        }());
      </script>
    `
    const expected = html`
      <p>Летний лагерь</p>
      <div
        data-embed-provider="vk"
        data-embed-id="wall-211296925_60"
        data-embed-src="https://vk.ru/widget_post.php?owner_id=-211296925&post_id=60&hash=bVYhst3km4JT6iZGIjNrIdnZCDT1"
        data-embed-url="https://vk.ru/wall-211296925_60"
      ></div>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it("should keep a div that holds the post's text as written", async () => {
    const value = html`
      <div id="vk_post_-56385211_5564">
      <div id="wpost_head_wrap" class="wpost_head_wrap clear_fix">
      <div class="wpost_head_name">
      <div class="wpost_head_date"><span style="font-size: medium;">Мы приглашаем всех желающих к сотрудничеству и спонсорству c нашим сервисом "MSKTS.RU" — как крупных интернет ресурсов, так и обычных интернет юзеров! </span></div>
      </div>
      </div>
      <div class="wpost_post_body_wrap wide_wall_module wall_module ta_l">
      <div id="wpost_post_body">
      <div id="wpt-56385211_5564" class="wall_post_cont _wall_post_cont">
      <div class="wall_post_text"><br /><span style="font-size: medium;">Что мы вам можем предложить? </span><br /><span style="font-size: medium;">- Реферальную программу; </span><br /><span style="font-size: medium;">- Спонсорство в виде предоставления сервера Teamspeak3 и/или денежное спонсирование Ваших ивентов.</span><br /><br /><span style="font-size: medium;">Присылайте свои заявки в Сообщения сообщества - Рассмотрим каждую!</span></div>
      </div>
      </div>
      </div>
      </div>
      <span style="font-size: medium;">
      <script type="text/javascript">// <![CDATA[
        (function(d, s, id) { var js, fjs = d.getElementsByTagName(s)[0]; if (d.getElementById(id)) return; js = d.createElement(s); js.id = id; js.src = "//vk.com/js/api/openapi.js?154"; fjs.parentNode.insertBefore(js, fjs); }(document, 'script', 'vk_openapi_js'));
        (function() {
          if (!window.VK || !VK.Widgets || !VK.Widgets.Post || !VK.Widgets.Post("vk_post_-56385211_5564", -56385211, 5564, 'DOeSsUDkSyEp6ztv6fo0pFZe3qc')) setTimeout(arguments.callee, 50);
        }());
      // ]]></script>
      </span>
    `
    const result = await convert(value)

    expect(result).toContain('Присылайте свои заявки в Сообщения сообщества - Рассмотрим каждую!')
    expect(result).not.toContain('data-embed-src')
  })

  it('should resolve every div of a script that fills several', async () => {
    const value = html`
      <div id="vk_post_-29531123_1340">&nbsp;</div>
      <div id="vk_post_-29531123_1341">&nbsp;</div>
      <script type="text/javascript">
        VK.Widgets.Post('vk_post_-29531123_1340', -29531123, 1340, 'pS9tEkS7Ul0yJMdgUf8kQJ3Iel8');
        VK.Widgets.Post('vk_post_-29531123_1341', -29531123, 1341, 'Rk0ZsLX3e8kWlJbfKt2v1HW9h0E');
      </script>
    `
    const expected = [
      'https://vk.ru/widget_post.php?owner_id=-29531123&post_id=1340&hash=pS9tEkS7Ul0yJMdgUf8kQJ3Iel8',
      'https://vk.ru/widget_post.php?owner_id=-29531123&post_id=1341&hash=Rk0ZsLX3e8kWlJbfKt2v1HW9h0E',
    ]
    const placeholders = parseHtml(await convert(value)).querySelectorAll('[data-embed-src]')
    const sources = [...placeholders].map((element) => element.getAttribute('data-embed-src'))

    expect(sources).toEqual(expected)
  })
})

describeForEachParser('vk video pages through the pipeline', (parseHtml) => {
  const convert = (value: string) => {
    return tidyContent(value, { parseHtmlFn: parseHtml, baseUrl: 'https://example.com/post' })
  }

  it('should replace a video naming a video page with the player', async () => {
    const value = html`
      <video
        class="elementor-video"
        src="https://vk.com/video-42258342_456239658?list=729f142272f3de38ec"
        controls=""
        preload="metadata"
      ></video>
    `
    const expected = html`
      <div
        data-embed-provider="vk"
        data-embed-id="-42258342_456239658"
        data-embed-src="https://vk.ru/video_ext.php?oid=-42258342&id=456239658"
        data-embed-url="https://vkvideo.ru/video-42258342_456239658"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should replace a video whose source names a video page with the player', async () => {
    const value = html`
      <p>
        <video controls="controls">
          <source src="https://vk.com/video-214240511_456239169">
        </video>
      </p>
    `
    const expected = html`
      <div
        data-embed-provider="vk"
        data-embed-id="-214240511_456239169"
        data-embed-src="https://vk.ru/video_ext.php?oid=-214240511&id=456239169"
        data-embed-url="https://vkvideo.ru/video-214240511_456239169"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it("should keep the video's poster as the thumbnail", async () => {
    const value = html`
      <video
        poster="https://example.com/poster.jpg"
        src="https://vk.com/video-42258342_456239658"
      ></video>
    `
    const expected = html`
      <div
        data-embed-provider="vk"
        data-embed-id="-42258342_456239658"
        data-embed-src="https://vk.ru/video_ext.php?oid=-42258342&id=456239658"
        data-embed-url="https://vkvideo.ru/video-42258342_456239658"
        data-embed-thumbnail="https://example.com/poster.jpg"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should drop a video naming the page of a video the post already frames', async () => {
    const value = html`
      <iframe src="https://vk.com/video_ext.php?oid=-42258342&id=456239658&hash=8cb3638a83a93268"></iframe>
      <video src="https://vk.com/video-42258342_456239658"></video>
    `
    const expected = html`
      <div
        data-embed-provider="vk"
        data-embed-id="-42258342_456239658"
        data-embed-src="https://vk.ru/video_ext.php?oid=-42258342&id=456239658&hash=8cb3638a83a93268"
        data-embed-url="https://vkvideo.ru/video-42258342_456239658"
        data-embed-ratio="16/9"
      ></div>
    `

    expect(await convert(value)).toEqualHtml(expected)
  })

  it('should leave a video that also names a file it plays', async () => {
    const value = html`
      <video controls>
        <source src="https://vk.com/video-214240511_456239169">
        <source
          src="https://example.com/video.mp4"
          type="video/mp4"
        >
      </video>
    `

    expect(await convert(value)).toEqualHtml(value)
  })

  it('should leave a vk file a video plays', async () => {
    const value =
      '<video controls src="https://vk.com/doc197234991_445357396?hash=effcf1ff05569f2f20&mp4=1"></video>'

    expect(await convert(value)).toEqualHtml(value)
  })
})
