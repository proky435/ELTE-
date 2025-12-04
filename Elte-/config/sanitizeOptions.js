// config/sanitizeOptions.js

const sanitizeOptions = {
    allowedTags: [ 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'p', 'a', 'ul', 'ol', /* 'nl' - ez nem standard tag */ 'li', 'b', 'i', 'strong', 'em', 'strike', 'code', 'hr', 'br', 'div', 'table', 'thead', 'caption', 'tbody', 'tr', 'th', 'td', 'pre', 'img' ],
    allowedAttributes: {
      a: [ 'href', 'name', 'target' ],
      // Engedélyezzük a style attribútumot is képeknél, ha szükséges pl. méretezéshez
      img: [ 'src', 'srcset', 'alt', 'title', 'width', 'height', 'style' ],
      // Opcionálisan engedélyezhetünk class attribútumokat
      p: ['class'], div: ['class'], span: ['class'], blockquote: ['class']
      // '*' : ['class'] // Minden engedélyezett tag-hez engedi a class-t
    },
    // További opciók szükség esetén:
    // selfClosing: [ 'img', 'br', 'hr', 'area', 'base', 'basefont', 'input', 'link', 'meta' ],
    // allowedSchemes: [ 'http', 'https', 'ftp', 'mailto', 'tel' ],
    // allowedSchemesByTag: {},
    // allowedSchemesAppliedToAttributes: [ 'href', 'src', 'cite' ],
    // allowProtocolRelative: true,
    // enforcedAttributes: {
    //   'a': { 'target': '_blank', 'rel': 'noopener noreferrer' } // Pl. külső linkek új lapon nyíljanak meg
    // }
};

module.exports = sanitizeOptions;