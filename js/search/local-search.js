$(function () {
  let loadFlag = false
  const domParser = typeof DOMParser !== 'undefined' ? new DOMParser() : null

  const escapeHtml = (str) => String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

  const escapeRegExp = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

  const decodeHtmlToPlainText = (raw) => {
    if (!raw) return ''
    const spaced = String(raw)
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|li|tr|td|th|h[1-6]|pre|blockquote|section|article)>/gi, ' ')
    let text = ''
    if (domParser) {
      const doc = domParser.parseFromString(spaced, 'text/html')
      text = doc.body ? (doc.body.textContent || '') : ''
    } else {
      text = spaced.replace(/<[^>]+>/g, ' ')
    }
    return text.replace(/\s+/g, ' ').trim()
  }

  const highlightSafe = (rawText, keywords) => {
    const validKeywords = Array.from(new Set(keywords.filter(Boolean)))
      .sort((a, b) => b.length - a.length)
    if (!validKeywords.length) return escapeHtml(rawText)
    const reg = new RegExp(validKeywords.map(escapeRegExp).join('|'), 'gi')
    let result = ''
    let lastIndex = 0
    let match
    while ((match = reg.exec(rawText)) !== null) {
      if (match.index > lastIndex) {
        result += escapeHtml(rawText.slice(lastIndex, match.index))
      }
      result += '<span class="search-keyword">' + escapeHtml(match[0]) + '</span>'
      lastIndex = reg.lastIndex
      if (match[0].length === 0) {
        reg.lastIndex += 1
      }
    }
    if (lastIndex < rawText.length) {
      result += escapeHtml(rawText.slice(lastIndex))
    }
    return result
  }

  const onEscapeKeydown = function (event) {
    if (event.code === 'Escape') {
      closeSearch()
    }
  }

  const openSearch = function () {
    $('body').css({
      width: '100%',
      overflow: 'hidden'
    })
    $('#local-search .search-dialog').css('display', 'block')
    $('#local-search-input input').focus()
    $('#search-mask').fadeIn()
    if (!loadFlag) {
      search(GLOBAL_CONFIG.localSearch.path)
      loadFlag = true
    }

    document.removeEventListener('keydown', onEscapeKeydown)
    document.addEventListener('keydown', onEscapeKeydown)
  }

  const closeSearch = function () {
    document.removeEventListener('keydown', onEscapeKeydown)
    $('body').css({
      width: '',
      overflow: ''
    })
    $('#local-search .search-dialog').css({
      animation: 'search_close .5s'
    })

    setTimeout(function () {
      $('#local-search .search-dialog').css({
        animation: '',
        display: 'none'
      })
    }, 500)

    $('#search-mask').fadeOut()
  }

  const searchClickFn = () => {
    $('a.social-icon.search').off('click.localSearch').on('click.localSearch', openSearch)
    $('#search-mask, .search-close-button').off('click.localSearch').on('click.localSearch', closeSearch)
  }

  searchClickFn()

  window.addEventListener('pjax:complete', function () {
    $('#local-search .search-dialog').is(':visible') && closeSearch()
    searchClickFn()
  })

  function search (path) {
    $.ajax({
      url: GLOBAL_CONFIG.root + path,
      dataType: 'xml',
      success: function (xmlResponse) {
        // get the contents from search data and pre-decode plain text once
        const datas = $('entry', xmlResponse).map(function () {
          const rawTitle = decodeHtmlToPlainText($('title', this).text()) || 'Untitled'
          const rawContent = decodeHtmlToPlainText($('content', this).text())
          const rawUrl = $('url', this).text().trim()
          return {
            title: rawTitle,
            titleLower: rawTitle.toLowerCase(),
            content: rawContent,
            contentLower: rawContent.toLowerCase(),
            url: rawUrl.startsWith('/') ? rawUrl : GLOBAL_CONFIG.root + rawUrl
          }
        }).get()

        const $input = $('#local-search-input input')[0]
        const $resultContent = $('#local-hits')[0]
        $input.addEventListener('input', function () {
          let str = '<div class="search-result-list">'
          const rawQuery = this.value.trim()
          const keywords = rawQuery.toLowerCase().split(/\s+/).filter(Boolean)
          $resultContent.innerHTML = ''
          if (rawQuery.length <= 0) {
            $('.local-search-stats__hr').hide()
            return
          }
          let count = 0
          // perform local searching
          datas.forEach(function (data) {
            let isMatch = true
            let firstOccur = -1

            if (data.titleLower !== '' || data.contentLower !== '') {
              keywords.forEach(function (keyword) {
                const indexTitle = data.titleLower.indexOf(keyword)
                const indexContent = data.contentLower.indexOf(keyword)
                if (indexTitle < 0 && indexContent < 0) {
                  isMatch = false
                } else if (firstOccur < 0 && indexContent >= 0) {
                  firstOccur = indexContent
                }
              })
            } else {
              isMatch = false
            }

            // show search results
            if (isMatch) {
              const titleHtml = highlightSafe(data.title, keywords)
              const safeUrl = escapeHtml(data.url)
              str += '<div class="local-search__hit-item"><a href="' + safeUrl + '" class="search-result-title">' + titleHtml + '</a>'
              count += 1
              $('.local-search-stats__hr').show()

              if (data.content !== '') {
                const matchPos = firstOccur >= 0 ? firstOccur : 0
                let start = matchPos - 30
                let end = matchPos + 100

                if (start < 0) {
                  start = 0
                  end = 130
                }
                if (end > data.content.length) {
                  end = data.content.length
                }

                const prefix = start > 0 ? '...' : ''
                const suffix = end < data.content.length ? '...' : ''
                const snippet = data.content.substring(start, end)
                str += '<p class="search-result">' + prefix + highlightSafe(snippet, keywords) + suffix + '</p>'
              }
              str += '</div>'
            }
          })
          if (count === 0) {
            str += '<div id="local-search__hits-empty">' + GLOBAL_CONFIG.localSearch.languages.hits_empty.replace(/\$\{query}/, escapeHtml(rawQuery)) +
              '</div>'
          }
          str += '</div>'
          $resultContent.innerHTML = str
          window.pjax && window.pjax.refresh($resultContent)
        })
      }
    })
  }
})
