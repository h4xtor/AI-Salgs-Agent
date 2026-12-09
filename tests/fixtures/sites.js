// Fixtures til søge-adapterne. Markup er skåret til efter de offentlige
// søgeresultater (december 2026) og er IKKE et bevis på, at siderne ser
// ens ud i morgen. Ændrer en side sig, skal testen opdateres sammen med parseren.
const traderaCard = (id, title, price) => `<div class="item-card"><a class="item-card__link" href="/item/${id}">
<img src="https://images.tradera.com/${id}.jpg" alt="">
<h3 class="item-card__title">${title}</h3>
<span class="item-card__price">${price}</span></a></div>`;

exports.tradera = `<html><head><title>bosch gsr | Tradera</title></head><body>
<div class="search-result">
${traderaCard(111111, 'Bosch Professional GSR 12V-15 bormaskin', '1 250 kr')}
${traderaCard(222222, 'Bosch GSR 12V-15 med 2 batterier', '1 495 kr')}
<div class="item-card"><a class="item-card__link" href="/category/bormaskiner">Bormaskiner</a></div>
</div></body></html>`;

exports.vinted = `<html><head><title>bosch | Vinted</title></head><body>
<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
  props: {
    pageProps: {
      items: [
        { title: 'Nike Air Max 90', price: { amount: '349.0', currency_code: 'DKK' }, url: '/items/123-nike-air-max', photo: { url: 'https://images.vinted.net/1.jpg' }, status: 'God' },
        { title: 'Uden pris', url: '/items/999' },
      ],
    },
  },
})}</script>
</body></html>`;

exports.sellpy = `<html><head><title>jeans | Sellpy</title></head><body>
<article class="product-card"><a href="/product/levis-501-abc"><img src="https://images.sellpy.com/1.jpg" alt="">
<h3 class="product-title">Levis 501 jeans</h3><span class="product-price">199 kr</span></a></article>
<article class="product-card"><a href="/product/uden-pris"><h3 class="product-title">Uden pris</h3></a></article>
</body></html>`;
