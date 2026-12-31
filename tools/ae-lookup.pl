use strict; use warnings;
use JSON::PP; use URI::Escape;
binmode(STDOUT,':encoding(UTF-8)');

# Asian-English set-code lookup.
#
#   perl tools/ae-lookup.pl --refresh                rebuild data/ae-catalogue.json
#   perl tools/ae-lookup.pl SOI-AE006                what is this code, who stocks it
#   perl tools/ae-lookup.pl "Cyber Barrier Dragon"   every AE printing of a card
#   perl tools/ae-lookup.pl --set SOI                the whole set
#
# Why this exists. A search engine cannot answer "SOI-AE006" because AE is the
# Asian-English region code, and almost everything indexed for that card is the
# TCG print, SOI-EN006. TCGplayer and Cardmarket are TCG-only, so they carry no
# AE row at all. Yugipedia is the one source that lists AE printings per set,
# and it refuses cross-origin requests, so it has to be fetched from here.
#
# README section 4 calls the missing harvester ae-catalogue-yugipedia.pl and
# names the fix. This is the harvest half of it, deliberately stopping at a JSON
# file. It does NOT write index.html. Baking means regenerating AE_NAMES, and
# JP_NAMES_EXTRA is appended to AE_NAMES at load, so every index in the OCG-JP
# catalogue depends on AE_NAMES keeping its present length and order. Rewriting
# it in place silently repoints the whole JP side at the wrong cards. That is a
# separate job that has to rebuild both catalogues together.

my $UA  = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36';
my $CAT = 'data/ae-catalogue.json';

# AE rarity shorthand as Yugipedia writes it. Unknown codes pass through rather
# than being dropped: a rarity this table has not met is still information.
my %RAR = (
  'C'=>'Common', 'NR'=>'Normal Rare', 'R'=>'Rare', 'SR'=>'Super Rare',
  'UR'=>'Ultra Rare', 'UtR'=>'Ultimate Rare', 'ScR'=>'Secret Rare',
  'UScR'=>'Ultra Secret Rare', 'ScUR'=>'Secret Ultra Rare',
  'PScR'=>'Prismatic Secret Rare', 'HR'=>'Holographic Rare',
  'GR'=>'Gold Rare', 'GScR'=>'Gold Secret Rare', 'PR'=>'Parallel Rare',
  'NPR'=>'Normal Parallel Rare', 'SPR'=>'Super Parallel Rare',
  'UPR'=>'Ultra Parallel Rare', 'MR'=>'Millennium Rare',
  'QCSR'=>'Quarter Century Secret Rare', 'QCScR'=>'Quarter Century Secret Rare',
  'SER'=>'Secret Rare', 'ExSR'=>'Extra Secret Rare',
  'DNPR'=>'Duel Terminal Normal Parallel Rare',
  'DRPR'=>'Duel Terminal Rare Parallel Rare',
);
sub rar_long {
  my $r = shift // '';
  join(' / ', map { $RAR{$_} // $_ } grep { length } split /\s*,\s*/, $r);
}

# Yugipedia set lines carry wiki cruft. Same cleaner as the JP harvester.
sub clean {
  my $s = shift // '';
  $s =~ s{\s*//.*$}{};
  $s =~ s{\s*\((?:card|anime|manga|Duel Links|Rush Duel)\)\s*$}{}i;
  $s =~ s{\[\[[^|\]]*\|([^\]]*)\]\]}{$1}g;
  $s =~ s{\[\[([^\]]*)\]\]}{$1}g;
  $s =~ s{['"]{2,}}{}g;
  $s =~ s/\s+/ /g; $s =~ s/^\s+|\s+$//g;
  return $s;
}

sub slurp_json {
  my ($f,$optional) = @_;
  open my $H,'<:raw',$f or do { return undef if $optional; die "$f: $!\n" };
  local $/; my $s = <$H>; close $H;
  return eval { JSON::PP->new->utf8->decode($s) };
}

# ---------------------------------------------------------------- refresh ----
sub refresh {
  my (@titles,$cont);
  for my $page (1..40) {
    my $u = 'https://yugipedia.com/api.php?action=query&list=allpages'
          . '&apnamespace=3006&aplimit=500&format=json';
    $u .= '&apcontinue='.uri_escape_utf8($cont) if defined $cont;
    my $j = eval { JSON::PP->new->utf8->decode(`curl -s -m 60 -A "$UA" "$u"`) } or last;
    push @titles, grep { /\(OCG-AE\)$/ } map { $_->{title} } @{$j->{query}{allpages}||[]};
    $cont = $j->{continue}{apcontinue} // $j->{'query-continue'}{allpages}{apcontinue};
    last unless defined $cont;
  }
  printf "OCG-AE set lists on Yugipedia: %d\n", scalar @titles;
  die "none found - the API shape may have changed\n" unless @titles;

  my (%sets,%at,$merged);
  $merged = 0;
  for (my $i=0; $i<@titles; $i+=40) {
    my $hi = $i+39 > $#titles ? $#titles : $i+39;
    my @batch = @titles[$i..$hi];
    my $u = 'https://yugipedia.com/api.php?action=query&prop=revisions&rvprop=content'
          . '&format=json&titles='.uri_escape_utf8(join('|',@batch));
    my $j = eval { JSON::PP->new->utf8->decode(`curl -s -m 90 -A "$UA" "$u"`) } or next;
    for my $pg (values %{$j->{query}{pages}||{}}) {
      my $txt = $pg->{revisions}[0]{'*'};
      next unless defined $txt;
      my $setname = $pg->{title} // '';
      $setname =~ s/^Set Card Lists://;
      $setname =~ s/\s*\(OCG-AE\)$//;
      for my $line (split /\n/, $txt) {
        next unless $line =~ /^\s*([A-Z0-9]{2,6})-AE([0-9A-Z]{3})\s*;/;
        my ($pre,$num) = ($1,$2);
        my @f = split /\s*;\s*/, $line;
        my $name = clean($f[1]);
        next unless length $name;
        my $rars = clean($f[2]);
        # A code appears on several pages - the set, its bonus pack, a reprint
        # listing - each naming only the rarities it covers. First-wins throws
        # real rarities away, so merge. (Same bug, same fix, as the JP side.)
        my $key = "$pre$num";
        if (my $row = $at{$key}) {
          $merged++;
          my %have = map { $_=>1 } grep { length } split /\s*,\s*/, $row->[2];
          for my $r (grep { length } split /\s*,\s*/, $rars) {
            next if $have{$r}++;
            $row->[2] = length($row->[2]) ? $row->[2].', '.$r : $r;
          }
          next;
        }
        my $row = [$num,$name,$rars];
        $at{$key} = $row;
        # Several pages share a prefix - the main set, its bonus pack, a
        # reprint listing - and whichever is fetched first would otherwise name
        # the set. AGOV came out as "Age of Overlord +1 Bonus Pack". Prefer the
        # main set: a title with no bonus/reprint qualifier, shortest wins.
        my $plain = $setname !~ /bonus pack|\+1|reprint|promotional/i;
        my $have  = $sets{$pre}{name};
        if (!defined $have
            || ($plain && !$sets{$pre}{plain})
            || ($plain == ($sets{$pre}{plain}//0) && length($setname) < length($have))) {
          $sets{$pre}{name}  = $setname;
          $sets{$pre}{plain} = $plain ? 1 : 0;
        }
        push @{$sets{$pre}{cards}}, $row;
      }
    }
    printf "  %d/%d pages\n", ($hi+1), scalar @titles;
  }
  for my $s (values %sets) {
    $s->{cards} = [ sort { $a->[0] cmp $b->[0] } @{$s->{cards}} ];
    delete $s->{plain};   # bookkeeping for the name choice, not catalogue data
  }

  my $n = 0; $n += scalar @{$sets{$_}{cards}} for keys %sets;
  my @t = localtime;
  my $stamp = sprintf "%04d-%02d-%02d", $t[5]+1900, $t[4]+1, $t[3];
  open my $O,'>:raw',$CAT or die "$CAT: $!\n";
  print $O JSON::PP->new->utf8->canonical->encode({ stamp=>"yugipedia $stamp", sets=>\%sets });
  close $O;
  printf "sets %d   printings %d   (merged %d repeat listings)\n",
         scalar(keys %sets), $n, $merged;
  printf "wrote %s (%.0f KB)\n", $CAT, (-s $CAT)/1024;
}

# ----------------------------------------------------------- availability ----
# The shops this project already harvests. Both are current-stock feeds: they
# answer "can I buy this today", never "does this printing exist".
sub shop_rows {
  my $code = shift;
  my @out;
  for my $src (['data/tcgc-prices.json','TCG Corner'], ['data/pc-prices.json','Players Club HK']) {
    my $d = slurp_json($src->[0], 1) or next;
    my $cur = $d->{cur} // 'USD';
    for my $r (@{$d->{rows}||[]}) {
      next unless defined $r->[0] && uc($r->[0]) eq uc($code);
      push @out, { shop=>$src->[1], price=>($r->[1]//0), name=>($r->[2]//''),
                   rar=>($r->[3]//'?'), cond=>($r->[4]//''),
                   avail=>(defined $r->[5] ? $r->[5] : 1), cur=>$cur };
    }
  }
  my $pl = slurp_json('data/played-stock.json', 1);
  if ($pl) {
    my $rows = ref $pl eq 'ARRAY' ? $pl : ($pl->{rows}||[]);
    for my $r (@$rows) {
      next unless ref $r eq 'ARRAY' && defined $r->[0] && uc($r->[0]) eq uc($code);
      push @out, { shop=>'TCG Corner (played)', price=>($r->[1]//0), name=>($r->[2]//''),
                   rar=>($r->[3]//'?'), cond=>($r->[4]//'played'),
                   avail=>(defined $r->[5] ? $r->[5] : 1), cur=>'USD' };
    }
  }
  return @out;
}

sub report_avail {
  my ($code,$name) = @_;
  my @rows = shop_rows($code);
  print "\n  Stock in the shops this project harvests\n";
  if (@rows) {
    for my $r (sort { $a->{price} <=> $b->{price} } @rows) {
      printf "    %-22s %-24s %8.2f %s  %s%s\n",
             $r->{shop}, $r->{rar}, $r->{price}, $r->{cur},
             ($r->{avail} ? 'in stock' : 'sold out'),
             (length $r->{cond} ? "  [$r->{cond}]" : '');
    }
  } else {
    print "    none - neither shop lists this code today.\n";
    print "    Those feeds are modern-set stock. A miss here says nothing about\n";
    print "    whether the printing exists; the catalogue above already settled that.\n";
  }

  print "\n  Where to look instead\n";
  my $q = $name ? "$name $code" : $code;
  printf "    eBay          https://www.ebay.com/sch/i.html?_nkw=%s\n", uri_escape_utf8($q);
  printf "    Yahoo! JP     https://auctions.yahoo.co.jp/search/search?p=%s\n", uri_escape_utf8($q);
  printf "    Carousell SG  https://www.carousell.sg/search/%s\n", uri_escape_utf8($q);
  if ($name) {
    (my $wiki = $name) =~ s/ /_/g;
    printf "    Yugipedia     https://yugipedia.com/wiki/%s\n", uri_escape_utf8($wiki);
  }
  print  "    Search the card NAME together with the code. Sellers rarely type AE\n"
       . "    codes, and a bare code matches the TCG print more often than the AE one.\n";
}

# ----------------------------------------------------------------- lookup ----
my $cat = slurp_json($CAT, 1);

sub need_cat {
  return if $cat;
  die "no $CAT yet - run:  perl tools/ae-lookup.pl --refresh\n";
}

sub show_code {
  my $code = uc shift;
  need_cat();
  my ($pre,$num) = $code =~ /^([A-Z0-9]{2,6})-?AE([0-9A-Z]{3})$/;
  die "not an Asian-English set code: $code  (expected like SOI-AE006)\n" unless $pre;
  my $set = $cat->{sets}{$pre};
  unless ($set) {
    print "$pre-AE$num\n";
    print "  The catalogue has no set '$pre'.\n";
    print "  Either it has no Asian-English release, or the catalogue is stale -\n";
    print "  rerun with --refresh. Catalogue stamp: ".($cat->{stamp}//'?')."\n";
    return;
  }
  my ($row) = grep { $_->[0] eq $num } @{$set->{cards}};
  unless ($row) {
    printf "%s-AE%s\n", $pre, $num;
    printf "  '%s' exists in Asian-English but has no card %s.\n", $set->{name}, $num;
    printf "  The set runs %s to %s (%d printings).\n",
           $set->{cards}[0][0], $set->{cards}[-1][0], scalar @{$set->{cards}};
    return;
  }
  printf "%s-AE%s\n", $pre, $num;
  printf "  Card     %s\n", $row->[1];
  printf "  Set      %s  (%s, %d printings)\n", $set->{name}, $pre, scalar @{$set->{cards}};
  # Yugipedia writes rarities as shorthand on most pages and in full on some.
  # Showing "Super Rare [Super Rare]" helps nobody; only echo the raw when it
  # actually differs from the expansion.
  my $long = rar_long($row->[2]);
  printf "  Rarities %s\n",
         (!length $row->[2] ? 'not recorded'
          : $long eq $row->[2] ? $long
          : "$long   [$row->[2]]");
  printf "  Source   %s\n", $cat->{stamp}//'?';
  report_avail("$pre-AE$num", $row->[1]);
}

sub show_name {
  my $q = lc shift;
  need_cat();
  my @hits;
  for my $pre (sort keys %{$cat->{sets}}) {
    my $set = $cat->{sets}{$pre};
    for my $r (@{$set->{cards}}) {
      push @hits, [$pre,$r,$set->{name}] if lc($r->[1]) eq $q;
    }
  }
  unless (@hits) {
    # fall back to substring, so a half-remembered name still lands
    for my $pre (sort keys %{$cat->{sets}}) {
      my $set = $cat->{sets}{$pre};
      for my $r (@{$set->{cards}}) {
        push @hits, [$pre,$r,$set->{name}] if index(lc $r->[1], $q) >= 0;
      }
    }
  }
  unless (@hits) { print "no Asian-English printing matching '$q'\n"; return }

  printf "%s\n", $hits[0][1][1];
  printf "  %d Asian-English printing%s\n\n", scalar @hits, (@hits==1 ? '' : 's');
  for my $h (@hits) {
    my ($pre,$r,$sn) = @$h;
    my @rows = shop_rows("$pre-AE$r->[0]");
    my @live = grep { $_->{avail} } @rows;
    my $stock = '-';
    if (@live) {
      my ($cheap) = sort { $a->{price} <=> $b->{price} } @live;
      $stock = sprintf "%.2f %s", $cheap->{price}, $cheap->{cur};
    } elsif (@rows) {
      $stock = 'sold out';
    }
    printf "  %-14s %-32s %-30s %s\n", "$pre-AE$r->[0]", $sn,
           (length $r->[2] ? rar_long($r->[2]) : '?'), $stock;
  }
  print "\n  Price column is current shop stock only (TCG Corner, Players Club HK).\n";
  print "  A dash means no shop lists it - not that the printing does not exist.\n";
}

sub show_set {
  my $pre = uc shift;
  need_cat();
  my $set = $cat->{sets}{$pre} or die "no Asian-English set '$pre' in the catalogue\n";
  printf "%s  (%s)  %d printings\n\n", $set->{name}, $pre, scalar @{$set->{cards}};
  for my $r (@{$set->{cards}}) {
    printf "  %s-AE%s  %-42s %s\n", $pre, $r->[0], $r->[1],
           (length $r->[2] ? rar_long($r->[2]) : '');
  }
}

# ------------------------------------------------------------------- main ----
my $arg = shift @ARGV;
unless (defined $arg) {
  print "Asian-English set-code lookup.\n\n";
  print "  perl tools/ae-lookup.pl --refresh                rebuild data/ae-catalogue.json\n";
  print "  perl tools/ae-lookup.pl SOI-AE006                resolve a code, show stock\n";
  print "  perl tools/ae-lookup.pl \"Cyber Barrier Dragon\"   every AE printing of a card\n";
  print "  perl tools/ae-lookup.pl --set SOI                list a whole set\n\n";
  print "Run --refresh first; everything else reads the cached catalogue.\n";
  exit 0;
}
if    ($arg eq '--refresh') { refresh() }
elsif ($arg eq '--set')     { my $p = shift @ARGV; die "--set needs a prefix, e.g. --set SOI\n" unless $p; show_set($p) }
elsif ($arg =~ /-?AE[0-9A-Z]{3}$/i) { show_code($arg) }
elsif ($arg =~ /^([A-Z0-9]{2,6})-(EN|FR|DE|IT|SP|PT|JP|KR)([0-9A-Z]{3})$/i) {
  # The code people actually find. Searching a card turns up its TCG print far
  # more readily than its Asian-English one, so arriving here with SOI-EN006 is
  # the normal case, not a mistake - translate it rather than failing.
  my ($pre,$reg,$num) = (uc $1, uc $2, uc $3);
  printf "%s-%s%s is the %s print.\n", $pre, $reg, $num,
         ($reg eq 'JP' ? 'OCG-JP' : $reg eq 'KR' ? 'OCG-KR' : 'TCG');
  print  "This tool covers Asian-English (AE). Trying the same set and number:\n\n";
  show_code("$pre-AE$num");
  print  "\n  Region numbering usually lines up but is not guaranteed to - check\n"
       . "  the card name above matches the one you were looking at.\n";
}
else  { show_name($arg) }
