// French (France) texts of releases.ts. Same order of groups and items as the source.
import type { ReleaseTexts } from '.';

export const RELEASES_FR: ReleaseTexts = {
  '2026.12.87': {
    title: "Prélèvement refusé : vérification des débits",
    items: [[
      "Si un débit lié à un achat par prélèvement refusé par la banque arrive, il est signalé à notre équipe pour vérification, même si vous avez fait un nouvel achat entre-temps.",
    ]],
  },
  '2026.12.86': {
    title: "Prélèvement en fin de mois",
    items: [[
      "Lors d’un achat par prélèvement en fin de mois, le renouvellement du 1er n’est débité qu’après confirmation du premier paiement par la banque. Si le premier paiement est refusé, le renouvellement n’est pas débité.",
    ]],
  },
  '2026.12.85': {
    title: "Page de paiement mise à jour",
    items: [[
      "Nous avons adapté la page de paiement aux règles actuelles du prestataire de paiement, y compris l’achat en milieu de mois avec renouvellement le 1er.",
    ]],
  },
  '2026.12.84': {
    title: "Demandes des personnes concernées en quatre langues",
    items: [[
      "Dans le formulaire public de demandes des personnes concernées, les types de demande et leurs descriptions apparaissent désormais en portugais, en anglais, en espagnol ou en français. L’e-mail de confirmation est envoyé dans la langue du formulaire.",
    ]],
  },
  '2026.12.83': {
    title: "TVA exacte au centime",
    items: [[
      "La TVA est désormais calculée ligne par ligne, comme sur la facture. Le montant affiché avant de payer, le montant débité et celui de la facture sont identiques, au centime près.",
    ]],
  },
  '2026.12.82': {
    title: "Confirmation avant de désactiver un module expiré",
    items: [[
      "Dans la gestion des licences, désactiver un module déjà expiré explique désormais ce qui se passe et demande une confirmation.",
    ]],
  },
  '2026.12.81': {
    title: "Préparation du renouvellement le 1er",
    items: [[
      "Nous avons préparé une façon plus simple de payer l’abonnement mensuel : renouvellement toujours le 1er, paiement des seuls jours restants lors d’un achat ou de l’ajout d’un module, et résiliation avec usage jusqu’à la fin de la période payée. Ce n’est pas encore actif et rien ne change dans ce que vous payez aujourd’hui.",
    ]],
  },
  '2026.12.80': {
    title: "Préparation du solde prépayé d’IA",
    items: [[
      "Nous avons préparé le solde prépayé d’IA : une fois activé, l’administrateur pourra acheter des packs, suivre la consommation et être averti avant que le solde soit épuisé. Il n’est pas encore actif et rien ne change dans ce que vous payez.",
    ]],
  },
  '2026.12.79': {
    title: "Validité des modules : avis et réactivation",
    items: [[
      "La facturation affiche la date à laquelle un module a expiré.",
      "Pour réactiver un module dont la validité est terminée, il faut choisir une nouvelle date ou confirmer qu’il est sans échéance.",
    ]],
  },
  '2026.12.78': {
    title: "Validité des modules",
    items: [[
      "Un module souscrit pour une durée déterminée cesse d’être actif à la fin de sa validité. Ce qui a déjà été créé n’est pas supprimé.",
    ]],
  },
  '2026.12.77': {
    title: "Messages d’accès plus clairs",
    items: [[
      "Une adresse publique mal saisie affiche « Cette page n’existe pas », au lieu de demander de vous connecter.",
      "Lorsque l’accès de l’organisation est suspendu, le message le dit. Les refus liés à la limite d’utilisateurs ne sont plus présentés comme un problème de licence.",
      "Lors de la désignation de l’équipe du canal de signalement, l’écran indique quand l’authentification à deux facteurs reste à activer, et où le faire.",
    ]],
  },
  '2026.12.76': {
    title: "Étiquetage des contenus d’IA",
    items: [[
      "Nouveau module Étiquetage de l’IA : il aide à déterminer si un contenu réalisé avec l’IA doit être signalé au titre de l’article 50 du règlement sur l’IA, à choisir l’étiquette, à la faire approuver et à conserver la preuve.",
      "Il comprend une politique d’étiquetage, les icônes officielles de l’Union européenne et une courte formation pour l’équipe.",
    ]],
  },
  '2026.12.75': {
    title: "Messages clairs quand une page n’est pas disponible",
    items: [[
      "Lorsque votre profil ne peut pas ouvrir une page, l’application explique pourquoi et à qui demander l’accès. Si seule une partie de la page est indisponible, un avis en haut en donne la raison.",
      "Une adresse inexistante affiche des liens vers le Tableau de bord, la Recherche et l’Aide, et lorsque la session expire l’écran de connexion l’indique.",
    ]],
  },
  '2026.12.74': {
    title: "Canal de signalement : échanges, pièces jointes et analyse des fichiers",
    items: [[
      "Dans le canal de signalement, la personne qui signale et l’équipe responsable peuvent échanger des messages et des pièces jointes dans le dossier, avec des rappels d’échéances. Les pièces jointes sont transmises sans les données de leur auteur.",
      "Les fichiers téléversés passent par une vérification antivirus avant d’être enregistrés.",
    ], [
      "Le contenu du canal de signalement est désormais chiffré, et les administrateurs de l’organisation ne voient que les chiffres du canal ; chaque dossier reste avec l’équipe désignée.",
    ]],
  },
  '2026.12.73': {
    title: "Menu et tableau de bord par profil",
    items: [[
      "Le menu n’affiche désormais que les pages que votre profil peut ouvrir, et le tableau de bord n’affiche plus de zéros là où vous n’avez pas accès.",
      "Le bouton « Créer » propose seulement ce que le profil peut créer, et les profils en lecture seule ne le voient plus. Les pages que le forfait de l’organisation n’inclut pas restent dans le menu, avec un cadenas.",
    ]],
  },
  '2026.12.72': {
    title: "Formulaires sur écrans bas et dates DORA",
    items: [[
      "Sur les écrans moins hauts, les formulaires en fenêtre défilent à l’intérieur et le bouton d’enregistrement reste accessible.",
      "Pour un incident DORA, la date de résolution ne peut plus être antérieure à la date de détection, ni à l’enregistrement ni à la modification.",
    ]],
  },
  '2026.12.71': {
    title: "Enregistrer un risque sur portable, installation d’iGuard et corrections",
    items: [[
      "iGuard : les instructions d’installation de l’agent et de la sonde réseau sont corrigées, et une vérification qui n’a pas pu être faite n’est plus comptée comme réalisée.",
      "Composants de base de la plateforme mis à jour dans le cadre de la maintenance de sécurité.",
    ], [
      "Sur les écrans d’ordinateur portable, les fenêtres d’enregistrement et de modification d’un risque tiennent à l’écran et le bouton d’enregistrement reste accessible.",
      "Le Centre de formation et l’Aide indiquent désormais « Bientôt disponible » pour les vidéos en préparation, sans bouton de lecture ni durée.",
      "Une demande d’une personne concernée ou un signalement qui vient d’arriver ouvre immédiatement son écran.",
      "À la connexion, un e-mail non valide affiche le message de l’application, et le tableau de bord ne répète plus le « + » dans les actions rapides.",
    ]],
  },
  '2026.12.70': {
    title: "Organe de direction, délais NIS2, rapports par module et corrections",
    items: [[
      "Les réunions et décisions de l’organe de direction sont désormais enregistrées sur la plateforme et visibles par les collègues qui y ont accès. Celles conservées uniquement dans votre navigateur peuvent être importées sur cet écran.",
    ], [
      "NIS2 : les organisations au Portugal disposent désormais des délais de notification du décret-loi 125/2025, dont la notification de fin d’impact et le rapport final en jours ouvrables.",
      "Chaque rapport suit les modules et le forfait de l’organisation : l’écran explique ce qui n’est pas disponible et les rapports déjà générés sont conservés.",
      "Dans DORA, les personnes avec droit d’écriture peuvent corriger la date de détection d’un incident enregistré, et la modification est consignée.",
    ], [
      "Dans le RGPD, l’alerte des 72 heures d’une violation de données ne disparaît qu’une fois la date de notification renseignée.",
      "Dans les Approbations, un vote met aussitôt à jour les listes et les compteurs, et dans les Politiques les lecteurs ne voient plus les actions de modification.",
      "Corrections sur les écrans ITSM, RACI, CAPA, RGPD, Surveillance de la conformité et Bibliothèque de contrôles.",
    ]],
  },
  '2026.12.69': {
    title: "Demandes des personnes concernées, Canal de signalement, Trust Center et accès par forfait",
    items: [[
      "Les administrateurs reçoivent désormais un avis, dans l’application et par e-mail, lorsqu’une demande arrive par le formulaire public du RGPD, sans donnée sur son auteur.",
    ], [
      "Lorsqu’une personne quitte l’équipe du Canal de signalement ou que son compte est désactivé, ses dossiers peuvent être confiés à une autre et l’équipe peut être enregistrée.",
      "Une demande d’une personne concernée déjà reçue peut toujours être lue et traitée, même sans le forfait qui inclut le RGPD.",
      "L’import Excel respecte le forfait : chaque type exige le même forfait que l’écran où ce contenu est créé.",
      "Le menu affiche un cadenas sur ce que le forfait n’inclut pas, et un accès expiré s’ouvre à nouveau lorsqu’il est de nouveau accordé.",
      "Dans le Trust Center, un accès accordé par l’équipe iComply permet de publier la page, et le résumé public affiche le nombre d’audits et de fournisseurs lorsque ces sections sont activées.",
    ]],
  },
  '2026.12.68': {
    title: 'Canal de signalement : équipe du canal et accès par dossier',
    items: [[
      'L’administrateur peut désigner le responsable de la conformité, le suppléant et les personnes chargées des signalements. Chaque dossier n’est ensuite vu que par ceux qui l’ont, et l’administrateur comme les autres n’ont que les totaux. La première désignation est définitive.',
      'Seules les personnes ayant un accès en modification au Canal de signalement et la vérification en deux étapes activée peuvent être désignées.',
      'Chaque dossier a désormais un responsable et jusqu’à trois personnes en appui, avec motif en cas de changement, déclaration de conflit d’intérêts et registre de qui l’a ouvert et modifié. La personne mise en cause dans un signalement ne le voit plus.',
      'Les personnes qui ont le dossier voient le nom et les coordonnées du lanceur d’alerte qui s’est identifié.',
      'Un nouveau signalement déclenche une alerte dans l’application et par e-mail, avec la référence et le délai uniquement. Sans équipe désignée, l’alerte va aux administrateurs.',
    ], [
      'Le délai d’accusé de réception s’affiche désormais comme 7 jours calendaires, ce qui a toujours été compté, et non 7 jours ouvrés.',
    ]],
  },
  '2026.12.67': {
    title: "Trust Center : module, synthèse des risques et davantage de profils pour le configurer",
    items: [[
      "Le Trust Center devient le module à 29 €/mois ou 290 €/an (hors TVA), inclus dans la formule Enterprise. Sans le module, ou avec une licence suspendue ou résiliée, la page publique n’est pas visible ; vos paramètres sont conservés.",
      "Les profils CISO, Responsable conformité et Consultant peuvent désormais ouvrir et modifier les paramètres du Trust Center.",
      "Les deux vues de la page publique affichent « Contrôles mis en œuvre » ; la section Risques, lorsqu’elle est activée, affiche les totaux par niveau et par statut, sans identifier aucun risque.",
      "Si la page publique ne se charge pas, elle explique ce qui se passe et propose le bouton « Réessayer ».",
    ], [
      "À l’enregistrement des paramètres, la confirmation ou l’erreur s’affiche.",
      "L’adresse publique n’apparaît qu’une fois la page publiée, et le texte de page masquée indique que personne ne peut la voir.",
      "Sur la page publique, le secteur de l’organisation est écrit en toutes lettres dans la langue du visiteur, au lieu d’un code interne.",
    ]],
  },
  '2026.12.66': {
    title: "La formule et les modules souscrits s’appliquent partout",
    items: [[
      "Le menu, les écrans et le serveur suivent désormais la même règle : ce que comprennent la formule, les modules supplémentaires et les options est ouvert ; le reste apparaît avec un cadenas et indique la formule nécessaire.",
    ], [
      "Les Politiques et le RGPD font désormais partie de la formule Professional, et le Canal d’alerte et le Trust Center de la formule Enterprise (ou de leur propre module). Les organisations qui utilisaient déjà les Politiques, le RGPD ou le Canal d’alerte conservent leur accès.",
      "Un signalement reçu peut toujours être lu et traité, même sans la formule qui comprend le Canal d’alerte.",
      "L’équipe iComply peut ouvrir une fonctionnalité à une organisation à titre d’exception, avec ou sans date de fin.",
      "La facturation est réservée aux administrateurs de l’organisation : les autres utilisateurs ne la voient plus dans la recherche ni dans les avis, qui les invitent désormais à contacter leur administrateur.",
    ], [
      "Le menu ne bloque plus les modules et options achetés séparément.",
      "L’Assistant IA s’ouvre aux organisations qui ont le module ou l’option AI Copilot.",
    ]],
  },
  '2026.12.65': {
    title: "Améliorations de la connexion et de la déconnexion",
    items: [[
      "Lorsque vous vous déconnectez ou vous connectez avec un autre compte, l’application recharge les données depuis le début.",
    ]],
  },
  '2026.12.64': {
    title: "Des automatisations autonomes, des comptes mieux protégés et un menu unique",
    items: [[
      "Les automatisations s’exécutent désormais seules : choisissez quand elles agissent et ce qu’elles font, activez la règle et suivez dans l’historique tout ce qui a été fait. Les règles que vous aviez déjà attendent votre activation.",
      "Des codes de récupération pour l’authentification à deux facteurs et un lien pour définir un nouveau mot de passe rendent la perte d’accès plus difficile.",
      "Vous pouvez générer un nouveau lien, le désactiver et fixer une date d’expiration aux liens publics des formulaires, des questionnaires fournisseurs et des accès auditeur.",
      "Dans les contrôles unifiés, vous pouvez indiquer la date de la prochaine revue, et les politiques gagnent la catégorie Finances.",
    ], [
      "Il n’y a plus qu’un seul menu, organisé par domaines, avec vos pages, vos favoris, les pages récentes et l’ordre de votre choix.",
      "Les icônes des domaines de gouvernance sont les mêmes dans l’application et sur le site.",
      "Le nombre d’utilisateurs inclus dans l’offre est désormais visible et respecté lors des invitations et des réactivations.",
      "L’assistant (Ctrl+J) est disponible pour tous les utilisateurs de l’organisation.",
    ], [
      "Modifier le titre ou le texte d’une politique approuvée exige une nouvelle approbation, et l’écran vous avertit avant d’enregistrer.",
      "Un risque ne peut être clos qu’une fois son traitement terminé, et accepter un risque exige une justification.",
      "Dans SOC 2, un critère partiel compte pour moitié et les critères non applicables sont exclus du score.",
      "Quand l’enregistrement est impossible, les écrans expliquent pourquoi et conservent votre saisie, et des références ou numéros de version en double ne peuvent plus apparaître.",
    ], [
      "Nous avons renforcé la protection des comptes et des données : quand les identifiants changent, les autres sessions se terminent immédiatement.",
      "Seules les personnes qui gèrent les liens publics peuvent les voir.",
    ]],
  },
  '2026.12.63': {
    title: "Demandes de documents, DORA, tableau de bord, iGuard et paramètres",
    items: [[
      "Dans les audits, « Demander des documents complémentaires » et « Demander une preuve » envoient un e-mail à la personne indiquée, et la demande est enregistrée dans l’audit avec le résultat de l’envoi.",
      "Les personnes ayant le profil de technicien informatique peuvent désormais escalader des incidents vers DORA. Dans DORA, elles gardent un accès en consultation seulement.",
    ], [
      "Le tableau de bord principal et le Compliance Monitor affichent le score DORA, identique à celui de l’écran DORA, et DORA compte désormais dans la maturité globale. Sans test de résilience, il reste « Aucune donnée ».",
      "Les actions rapides du tableau de bord ouvrent directement le formulaire d’un nouveau risque, audit, CAPA ou preuve, et les personnes en lecture seule sur un module ne voient plus son raccourci de création.",
      "Le menu sous votre nom et les onglets des Paramètres n’affichent plus que les réglages auxquels vous avez accès.",
    ], [
      "Sur le tableau de bord, le nombre de risques critiques ne compte plus que les risques ouverts.",
      "Dans DORA, la carte « Tests à venir » compte tous les tests ; auparavant elle en affichait 5 au maximum.",
      "Dans iGuard, la liste indique l’utilisateur de chaque appareil et la date du dernier rapport, et les appareils révoqués ou n’ayant jamais rien transmis ne comptent plus dans la répartition par score.",
      "Dans les demandes des personnes concernées (RGPD), un délai prolongé est conservé même si le champ est effacé.",
    ]],
  },
  '2026.12.62': {
    title: "Notifications, DORA, Gouvernance, modules complémentaires et accès renforcés",
    items: [[
      "L’envoi des notifications respecte désormais les préférences de chacun : canal, types et fréquence (immédiate, résumé quotidien ou hebdomadaire).",
      "Dans la veille réglementaire, l’archivage d’une entrée est enregistré pour toute l’organisation.",
    ], [
      "Le score DORA ne déduit plus que les incidents majeurs encore ouverts ou en cours d’investigation ; les incidents résolus ou clôturés ne le font plus baisser.",
      "Sur téléphone et tablette, les pages Preuves, Portail d’audit, Paramètres et Facturation ne sont plus coupées.",
      "La suppression d’un prestataire du registre DORA ou d’un webhook demande désormais une confirmation.",
      "La connexion avec vérification en deux étapes compte pour une seule tentative, et l’écran Sécurité explique pourquoi un code a été refusé.",
    ], [
      "Dans DORA, les profils en lecture seule ouvrent les incidents, tests et prestataires avec Voir, sans boutons que le système refuserait.",
      "Dans la Bibliothèque et la Matrice des contrôles, un échec de chargement ne ressemble plus à une liste vide et vous pouvez réessayer.",
      "L’invitation de l’auditeur, la demande publique de droits RGPD et le questionnaire fournisseurs n’annoncent un e-mail envoyé que lorsqu’il est réellement parti.",
      "Les personnes sans autorisation d’audit voient désormais l’écran d’accès restreint dans le Portail d’audit au lieu d’une liste vide.",
      "Dans les demandes RGPD et les fournisseurs, les champs et dates effacés sont bien enregistrés, et le compteur des demandes RGPD réapparaît.",
      "Les alertes de vulnérabilités et de veille ouvrent la liste correspondante, et les filtres ISO 27001 et SOC 2 de la veille, qui ne trouvaient jamais rien, ont été retirés.",
      "Seul un brouillon de politique peut être envoyé en révision, et un brouillon reste sans approbateur.",
      "L’écran et l’aide indiquent désormais que l’authentification unique (SSO) n’est pas encore disponible.",
      "La page de synthèse du Trust Center reflète immédiatement les changements, y compris lorsqu’elle n’est plus publique.",
    ], [
      "Chaque code de vérification en deux étapes ne sert qu’une seule fois.",
      "La documentation technique de l’API demande désormais une session ouverte, et chaque profil ne reçoit que les données de licence et de projets nécessaires.",
      "Renforcement de la confidentialité du canal de signalement.",
    ]],
  },
  '2026.12.61': {
    title: "ISO 27701 : enregistrements conservés sur la plateforme",
    items: [[
      "Dans ISO 27701, les transferts internationaux et les sous-traitants ultérieurs sont désormais enregistrés sur la plateforme, visibles par les personnes ayant accès dans l’organisation.",
      "Les anciens enregistrements conservés uniquement dans un navigateur peuvent être importés, après confirmation de l’organisation, sans les supprimer ni les dupliquer.",
    ], [
      "Pour ces enregistrements, la suppression demande une confirmation, les échecs d’enregistrement ou de chargement affichent un message et les utilisateurs en lecture seule ne voient pas les boutons de modification.",
    ]],
  },
  '2026.12.60': {
    title: "Fournisseurs en lecture seule",
    items: [[
      "Dans les Fournisseurs, les utilisateurs en lecture seule ne voient plus non plus l’envoi de questionnaires, la modification des modèles, l’application du score ni la création de la première évaluation.",
    ]],
  },
  '2026.12.59': {
    title: "Accès en lecture, compteurs et RACI",
    items: [[
      "Les utilisateurs en lecture seule ne voient plus de boutons inutilisables dans les Preuves, la Gestion des services informatiques et les Fournisseurs.",
      "Les compteurs des Preuves indiquent le total par statut même lorsque la liste est filtrée, et le résumé RACI compte tous les types de fiches.",
      "Dans DORA, la date de détection d’un incident déjà enregistré est affichée en lecture seule, et les réunions de l’organe de direction conservent leur heure lors d’un nouvel enregistrement.",
      "Dans le menu, la liste Récent suit la langue choisie, et une demande de l’auditeur sans objet est refusée avec un message clair.",
    ]],
  },
  '2026.12.58': {
    title: "Heures des incidents et noms dans la matrice RACI",
    items: [[
      "Dans DORA, NIS2 et les formations du canal d’alerte, l’heure saisie dans le formulaire est celle enregistrée, y compris à l’heure d’été.",
      "Dans la matrice RACI et dans Mon rôle, chaque fiche apparaît par son nom au lieu d’un code.",
    ]],
  },
  '2026.12.57': {
    title: "Approbations, matrice RACI, profils et alertes",
    items: [[
      "Il est désormais possible de demander des approbations et d’attribuer des rôles RACI depuis les fiches elles-mêmes, comme les risques, politiques, projets, audits et actions correctives, et l’onglet Mon rôle affiche les attributions.",
    ], [
      "Dans le canal d’alerte, l’évolution des derniers mois inclut désormais les mois de l’année précédente.",
      "La création d’un profil personnalisé avec un nom déjà utilisé en indique la raison, et un profil avec un niveau d’autorisation non valide n’empêche plus l’écran de s’ouvrir.",
    ]],
  },
  '2026.12.56': {
    title: "Profils, NIS2, DORA, politiques et RGPD",
    items: [[
      "Il est désormais possible de modifier un profil personnalisé, et les préférences de notification sont enregistrées dans votre compte.",
      "Dans DORA, l’enregistrement d’un incident ou d’un test conserve tous les champs du formulaire, et un champ facultatif peut être vidé.",
      "Dans NIS2, les notifications sont enregistrées dans l’ordre, une seule fois chacune et avec confirmation, et les retards ne comptent que ce qui reste à envoyer.",
      "Modifier le texte d’une politique approuvée ou en révision la remet en brouillon, avec un avertissement, et les lecteurs peuvent confirmer l’avoir lue.",
      "Dans le RGPD, la violation de données comporte les dates de notification et la référence de l’autorité, la demande d’une personne concernée a une date de réception, et les heures ne se décalent plus au nouvel enregistrement.",
      "La réouverture d’un audit ou d’une action corrective supprime sa date de clôture.",
    ]],
  },
  '2026.12.55': {
    title: "Utilisation de l’IA, tâches, Gouvernance et modules",
    items: [[
      "La page Utilisation de l’IA affiche désormais les requêtes effectuées et les tokens consommés, par fonctionnalité, à partir de cette version.",
      "Une fonctionnalité désactivée n’apparaît plus dans le menu, et sa page indique qu’elle est indisponible.",
      "Dans Tâches, on peut choisir le responsable et en réattribuer plusieurs à la fois, et le chronomètre, les saisies de temps et les totaux réapparaissent.",
      "Le responsable CIS est enregistré, les exigences TISAX affichent leur titre, les durées des tests de continuité sont enregistrées correctement et les cartes Intégrations ouvrent une nouvelle intégration.",
      "L’analyse des écarts n’indique plus l’absence d’écarts quand il n’y a pas encore de contrôles ou que les données ne se chargent pas.",
      "L’Horizon réglementaire affiche toutes les obligations, celles à impact critique en premier, et signale un changement de statut non enregistré.",
    ], [
      "Dans la Bibliothèque de contrôles, il est désormais possible de sélectionner les contrôles un à un.",
    ]],
  },
  '2026.12.54': {
    title: "Audits, Ressources humaines, Notifications, import Excel et sessions",
    items: [[
      "Dans Audits, la liste de contrôle exportée correspond à l’écran et le PDF exporté porte la date du jour.",
      "Dans les actions correctives (CAPA), on peut choisir le responsable et le constat, et les lecteurs consultent sans modifier.",
      "Dans le Portail d’audit, les demandes de documents préparent un e-mail dans votre messagerie au lieu d’annoncer un envoi qui n’avait pas lieu, et les demandes de l’auditeur peuvent être lues et traitées.",
      "Dans Ressources humaines, le bouton de nouveau contrat ouvre le formulaire et la formation conserve le collaborateur, l’état, l’achèvement, la validité et le certificat.",
      "La page Notifications affiche à nouveau les notifications, avec des onglets par sujet et « Charger plus ».",
      "Dans le Canal de signalement, le rapport annuel et la tendance mensuelle se chargent à nouveau.",
      "Dans l’import Excel, les modèles se téléchargent et l’historique montre chaque import avec son état et le nombre de lignes.",
      "L’ouverture par son adresse d’une page d’un forfait supérieur affiche désormais l’avis de forfait, comme le faisait déjà le menu.",
    ], [
      "Avec « Se souvenir de moi », la session dure les 30 jours indiqués à l’écran. La déconnexion et le changement de mot de passe mettent fin au renouvellement des sessions.",
      "Protection renforcée des identifiants des intégrations, des e-mails et des zones réservées à la gestion de la plateforme.",
    ]],
  },
  '2026.12.53': {
    title: "Accès des auditeurs, clés des intégrations et code à deux facteurs",
    items: [[
      "Dans le Portail d’audit, les liens d’accès des auditeurs ne sont désormais disponibles que pour les personnes qui peuvent gérer les Audits.",
      "Protection renforcée des clés des intégrations de preuves.",
      "Le code à deux facteurs accepte désormais un petit écart d’horloge entre le téléphone et le serveur.",
    ]],
  },
  '2026.12.52': {
    title: "Réinitialiser et modifier le mot de passe",
    items: [[
      "La réinitialisation du mot de passe par le lien reçu par e-mail fonctionne à nouveau, et la page indique ce qui manque lorsqu’un champ est vide, trop court ou ne correspond pas.",
      "La modification de son propre mot de passe fonctionne à nouveau sur tous les comptes.",
      "La page Paramètres > Sécurité est désormais accessible à tous les utilisateurs, pour changer le mot de passe et l’authentification à deux facteurs.",
    ]],
  },
  '2026.12.51': {
    title: "Décompte par référentiel corrigé",
    items: [[
      "La matrice de couverture et l’analyse des écarts comptent désormais des contrôles : un contrôle portant plusieurs clauses d’un même référentiel ne compte qu’une fois.",
      "Pour chaque écart, le nombre d’exposition réglementaire indique désormais combien de référentiels sont concernés.",
      "La matrice par catégorie des Contrôles unifiés applique le même décompte.",
    ]],
  },
  '2026.12.50': {
    title: "Code à deux facteurs à la connexion",
    items: [[
      "Avec l’authentification à deux facteurs activée, la connexion demande désormais le code de l’application d’authentification.",
      "En cas de perte de l’application d’authentification, demandez à l’Administrateur de réinitialiser cette authentification dans Utilisateurs.",
    ]],
  },
  '2026.12.49': {
    title: "Sécurité des accès renforcée",
    items: [[
      "Nous avons renforcé la séparation entre organisations et le contrôle des accès dans plusieurs domaines.",
      "Intégrations de preuves : les secrets enregistrés ne sont plus affichés ; à la modification, laisser le champ tel quel conserve la valeur.",
      "La suspension d’un utilisateur annule les invitations et les liens de réinitialisation du mot de passe en attente.",
    ]],
  },
  '2026.12.48': {
    title: "Renforcement de la sécurité",
    items: [[
      "Nous avons renforcé la vérification des données envoyées lors de l'enregistrement.",
    ]],
  },
  '2026.12.47': {
    title: 'Preuves par lot, aide et recherche',
    items: [[
      'Preuves : l’approbation ou le rejet de plusieurs preuves à la fois fonctionne à nouveau, et l’écran prévient quand ce n’est pas possible.',
      'Aide : la carte qui invite votre équipe ouvre la page des utilisateurs.',
      'Recherche : « couverture des contrôles » ouvre la carte des référentiels.',
    ]],
  },
  '2026.12.46': {
    title: "DORA : sans enregistrement, pas de score",
    items: [[
      "Sans test de résilience enregistré, la page DORA n’affiche plus de score ni de niveau : elle indique désormais « Aucune donnée ».",
      "Sans incident ni test enregistré, le risque TIC indique « Aucune donnée » au lieu de « Faible ».",
      "Les cinq piliers DORA n’affichent plus de coches, qui étaient identiques pour toutes les organisations.",
    ]],
  },
  '2026.12.45': {
    title: "Règlement sur l’IA sans doublons",
    items: [[
      "L’analyse des écarts n’affiche plus deux fois le règlement sur l’IA : tous les contrôles sont regroupés sous la même désignation, y compris ceux déjà importés du catalogue.",
      "La matrice de couverture compte désormais, pour le règlement sur l’IA, le contrôle d’analyse d’impact relative à la protection des données.",
      "Dans la bibliothèque de contrôles, l’étiquette du règlement sur l’IA retrouve sa couleur.",
    ]],
  },
  '2026.12.44': {
    title: 'Preuves et demandes de l’auditeur',
    items: [
      ['Portail de l’auditeur : un accès dont la validité est dépassée n’accepte plus de nouvelles demandes.'],
      ['Contrôles renforcés lors du téléversement des preuves.'],
    ],
  },
  '2026.12.42': {
    title: "Décompte des incidents critiques corrigé",
    items: [[
      "Le tableau de bord principal compte désormais les incidents informatiques ouverts de priorité P1 (critique).",
      "Un incident NIS2 dont le rapport final a été envoyé ne compte plus comme ouvert.",
      "La carte des incidents critiques ouvre désormais la liste des incidents, y compris pour le RGPD et NIS2.",
    ]],
  },
  '2026.12.41': {
    title: "Fichiers avec des accents dans le nom",
    items: [[
      "Le téléversement d’un fichier dont le nom contient des accents ne provoque plus d’erreur : preuves, pièces jointes du support et des politiques.",
      "Les rapports « Lacunes de preuves » et « Rapport d’audit » sont de nouveau générés.",
    ]],
  },
  '2026.12.40': {
    title: 'Actualités réglementaires des sources officielles',
    items: [
      [
        'Avec l’add-on Regulatory Monitoring, iComply collecte trois fois par jour les publications de sources officielles du Portugal et de l’Union européenne et, si vous les choisissez, d’Espagne, de France, du Royaume-Uni, d’Italie et de l’OCDE.',
        'Choisissez les thèmes et les sources suivis par l’organisation et recevez, si vous le souhaitez, une alerte quotidienne par e-mail et dans l’application.',
        'Transformez une publication en changement enregistré ou en tâche avec un responsable et une échéance.',
      ],
      [
        'La marque de lecture appartient désormais à chaque organisation.',
        'Le bouton qui chargeait des exemples a été retiré. Les exemples déjà chargés restent visibles sans l’add-on, identifiés comme « Exemple ».',
      ],
    ],
  },
  '2026.12.38': {
    title: 'Téléchargement des preuves et des pièces jointes',
    items: [
      ['Sur l’écran Preuves, chaque fichier peut être téléchargé.'],
      [
        'Portail de l’auditeur : le téléchargement des preuves fonctionne désormais.',
        'Les pièces jointes des demandes d’assistance peuvent de nouveau être téléchargées.',
        'Les noms de fichiers accentués sont conservés tels qu’ils ont été envoyés.',
      ],
      ['Protection renforcée de l’accès aux fichiers enregistrés.'],
    ],
  },
  '2026.12.37': {
    title: "Escalader les incidents informatiques vers DORA",
    items: [
      [
        "ITSM : chaque incident dispose du bouton « Escalader vers DORA », pour les personnes pouvant écrire dans les modules ITSM et DORA.",
        "L’incident DORA reçoit sa gravité selon la priorité (P1 et P2 : Majeur ; P3 : Significatif ; P4 : Mineur), une catégorie initiale et le système concerné. Vérifiez-les dans le module DORA.",
        "La liste indique les incidents déjà escaladés, et un même incident n’est pas escaladé deux fois.",
      ],
      ["API : l’escalade d’un incident informatique vers le registre des incidents DORA n’échoue plus."],
    ],
  },
  '2026.12.36': {
    title: 'Les audits réapparaissent',
    items: [[
      'La page Audits affichait zéro enregistrement : la liste, les compteurs et le filtre par statut sont de retour.',
      'L’onglet des constats affiche à nouveau les constats enregistrés.',
      'Les prochains audits ne montrent que ceux planifiés ou en cours dans les 90 jours à venir, le plus proche en premier.',
      'Il est désormais possible d’enregistrer un constat sans remplir la description.',
    ]],
  },
  '2026.12.35': {
    title: 'Nouveaux rapports, quatre langues et le Board Pack en PDF',
    items: [
      [
        'Nouveaux rapports : état par norme et déclaration d’applicabilité, fournisseurs, politiques et acceptations, RGPD et incidents (NIS2, DORA et exploitation informatique).',
        'Les fichiers PDF, Excel et JSON sont produits en portugais, anglais, espagnol ou français, au choix.',
        'Le Board Pack a son propre PDF. À la demande d’approbation, le contenu est figé et les signataires disposant d’un compte sont prévenus par e-mail, lorsque l’envoi est configuré ; vous pouvez renvoyer ou retirer la demande.',
        'Module complémentaire Advanced Reporting (59 €/mois) : tableau de bord exécutif, audits, constats et CAPA consolidés, rapports sur mesure, évolution par rapport à la période précédente et fichier joint aux envois planifiés.',
      ],
      [
        'Les retards, les dates de clôture et les actions correctives se comptent de la même façon dans tous les rapports.',
        'Le rapport d’un audit montre la preuve, les échéances dépassées et ce qui a été fait dans chaque action.',
        'Chaque personne génère et voit les rapports des modules auxquels elle a accès.',
      ],
      [
        'L’échéance du rapport final NIS2 est désormais d’un mois après la notification.',
        'Les filtres qui ne s’appliquent pas à un rapport sont ignorés, et le fichier l’indique.',
      ],
    ],
  },
  '2026.12.34': {
    title: "Corriger un texte sans attendre une nouvelle version",
    items: [
      [
        "L'équipe iComply peut désormais corriger un texte de l'application, dans toutes les langues, sans publier de nouvelle version.",
        "L'écran des traductions n'apparaît plus dans le menu des organisations clientes, où les modifications étaient sans effet.",
      ],
      [
        "Contrôle renforcé sur les personnes autorisées à modifier les textes de l'application.",
      ],
    ],
  },
  '2026.12.33': {
    title: "Réception des données dans iGuard",
    items: [
      ["Les données envoyées à iGuard avec le jeton d’une sonde réseau ou d’un appareil sont désormais acceptées ; elles étaient auparavant toujours refusées.", "iGuard, Statistiques : les pourcentages des vérifications ne peuvent plus dépasser 100 %."],
      ["Le jeton d’une sonde réseau n’est plus affiché qu’aux personnes qui peuvent gérer iGuard, et les données reçues sont vérifiées plus strictement."],
    ],
  },
  '2026.12.32': {
    title: "Les réponses aux formulaires sont consultables dans l’application",
    items: [
      [
        "Dans « Formulaires de collecte », « Voir les réponses » affiche chaque réponse avec les questions, le nom, l’e-mail et la date, 20 par page.",
      ],
      [
        "Le type de champ « fichier », qui enregistrait le nom sans envoyer le fichier, a été retiré. Les formulaires qui l’utilisaient ne posent plus cette question.",
        "Dans les questions à choix (liste, choix unique et cases à cocher), il est désormais possible de saisir plusieurs options.",
      ],
      [
        "Seules les personnes qui gèrent les formulaires peuvent consulter les réponses.",
      ],
    ],
  },
  '2026.12.31': {
    title: "Dispositif d’alerte et formulaires ouverts aux personnes sans compte",
    items: [
      [
        "Les personnes sans compte peuvent de nouveau déposer un signalement, consulter son état et répondre à un formulaire partagé par lien.",
        "« Copier le lien public » copie désormais le lien du dispositif de votre organisation. Si vous avez diffusé un lien copié auparavant, remplacez-le.",
        "Un signalement qui n’est pas enregistré n’est plus présenté comme reçu.",
        "Les réponses aux formulaires sont vérifiées : champs obligatoires et options prévues.",
      ],
      [
        "Confidentialité renforcée pour les lanceurs d’alerte, notamment avec de nouveaux codes de référence qui ne sont plus séquentiels.",
      ],
    ],
  },
  '2026.12.30': {
    title: "Trust Center public : uniquement les données de votre organisation",
    items: [
      [
        "La page publique s’ouvre pour les visiteurs non connectés et affiche les données de votre organisation, au lieu d’un exemple ou d’un avis d’indisponibilité. Si vous l’avez activé, vérifiez dans ses paramètres ce qui est visible",
        "Les contrôles mis en œuvre sont désormais ceux qui sont enregistrés. Sans contrôle enregistré, le chiffre n’est pas affiché",
        "Un audit terminé n’est plus présenté comme « réussi »",
        "Les audits réalisés ne comptent que les audits terminés, et les fournisseurs évalués que ceux qui ont une évaluation",
        "Si les données ne peuvent pas être chargées, la page le dit au lieu d’afficher une organisation d’exemple",
      ],
      [
        "Ce que l’organisation choisit de ne pas afficher n’est plus envoyé à la page publique",
      ],
    ],
  },
  '2026.12.29': {
    title: "Le tableau de bord principal n’affiche que les données de votre organisation",
    items: [[
      "Sans historique enregistré, l’évolution de la conformité l’indique au lieu de tracer une courbe d’exemple.",
      "Audits, actions correctives, risques critiques, échéances et couverture par norme reflètent désormais ce qui est enregistré.",
      "Les incidents critiques ouverts sont désormais comptés (RGPD, NIS2, DORA et ITSM).",
    ]],
  },
  '2026.12.28': {
    title: 'Des rapports plus complets et le téléchargement corrigé',
    items: [
      [
        'Dans Rapports, filtrez par projet, norme et période : le filtre vaut pour les indicateurs à l’écran et pour les fichiers que vous générez.',
        'Carte de chaleur des risques ouverts, graphiques des risques, des tâches et des preuves, et avancement des projets.',
        'Les rapports planifiés peuvent être générés immédiatement et limités à un projet et à une norme ; l’historique se filtre par type et permet de supprimer.',
      ],
      [
        'Les fichiers comportent une synthèse, les points d’attention et le détail, et leur nom commence par la date. Les documents sont rédigés en portugais.',
        'Dans Board Reports, chaque signataire signe le board pack dans l’application.',
      ],
      [
        'Le téléchargement d’un rapport ne provoque plus d’erreur réseau, y compris depuis la page d’un audit.',
        'Les planifications quotidiennes s’exécutent désormais tous les jours.',
        'Board Reports n’affiche plus de chiffres d’exemple ; l’onglet d’évolution du score a été retiré, faute d’historique réel.',
      ],
    ],
  },
  '2026.12.27': {
    title: "Écrans de gouvernance lisibles",
    items: [[
      "Gouvernance : l’analyse des écarts, la matrice de couverture et l’horizon réglementaire sont de nouveau lisibles.",
    ]],
  },
  '2026.12.26': {
    title: "Écrans en portugais, anglais, espagnol et français",
    items: [
      [
        "Les menus, écrans, aide, documentation, recherche et pages publiques suivent la langue choisie.",
        "Les nouveautés et les messages d’erreur arrivent dans la même langue, et les dates suivent le format de chacune.",
      ],
      [
        "Titres du menu qui apparaissaient en anglais dans la version portugaise.",
      ],
    ],
  },
  '2026.12.25': {
    title: 'Impact sur les droits fondamentaux (article 27 du règlement sur l’IA)',
    items: [[
      'Module FRIA Engine : questionnaire guidé suivant les six éléments de l’article 27, avec l’indication des cas où l’analyse est exigée.',
      'Lien avec le système de l’inventaire d’IA et avec l’AIPD, droits fondamentaux concernés, risques avant et après les mesures, contrôle humain et mécanisme de réclamation.',
      'Approbation avec conservation de chaque version, révision avec le motif de la modification, enregistrement de la notification à l’autorité et alerte avant la date de révision.',
      'Document PDF de chaque version. Ce qui est enregistré reste visible et peut être téléchargé sans le module.',
    ]],
  },
  '2026.12.24': {
    title: "Écarts, SoA complète et bibliothèque de contrôles lisible",
    items: [[
      "Contrôles unifiés : les contrôles marqués « Écart » apparaissent désormais dans l’analyse des écarts, et en premier.",
      "Déclaration d’applicabilité : lorsque seuls quelques contrôles du catalogue existaient, les autres sont ajoutés, sans modifier ceux déjà présents.",
      "Gouvernance : la bibliothèque de contrôles redevient lisible.",
      "Gouvernance : dans la matrice de couverture, un contrôle « Vérifié » n’apparaît plus comme un écart.",
    ]],
  },
  '2026.12.23': {
    title: 'La session vaut désormais pour tous les onglets',
    items: [[
      'Sans « Se souvenir de moi », ouvrir l’application dans un autre onglet du même navigateur ne demande plus de se reconnecter. La session dure tant que le navigateur est ouvert ; si le navigateur restaure la session précédente à la réouverture, elle peut être conservée',
      'La déconnexion dans un onglet vaut aussi pour les autres',
    ]],
  },
  '2026.12.22': {
    title: 'Vulnérabilités : registre, délais et preuve du traitement',
    items: [[
      'Module Vulnerability Tracking : enregistrez les vulnérabilités avec leur gravité (CVSS), l’actif concerné, le responsable et le statut, et voyez ce qui est en retard.',
      'Délais de correction par gravité, définis par l’organisation, avec un récapitulatif quotidien des alertes aux responsables.',
      'Import du CSV des outils d’analyse, avec aperçu ; un import ultérieur ne crée pas de doublons et rouvre ce qui est réapparu.',
      'Liens avec les risques et les preuves, historique du traitement, export CSV et rapport PDF pour l’auditeur.',
    ]],
  },
  '2026.12.21': {
    title: 'Tarif du module Preuve signée',
    items: [['Module Preuve signée : 49 € par mois ou 490 € par an, hors TVA.']],
  },
  '2026.12.20': {
    title: 'Acceptation signée de la politique d’IA et d’autres politiques',
    items: [[
      'Module Preuve signée : à partir d’une politique approuvée, la signature est demandée aux personnes avec ou sans compte (au moyen d’un lien personnel envoyé par e-mail), avec un délai facultatif.',
      'Chaque demande conserve une copie figée du texte et des pièces jointes. Chaque signature a un justificatif PDF, et l’organisation voit qui a signé, qui manque et si un enregistrement a été modifié.',
      'Pour la politique d’IA, les signatures apparaissent comme preuve dans les mesures 5.2, 7.3, A.2.2 et A.2.4 de l’ISO/IEC 42001.',
      'Nouvelle page Signatures, où chaque personne lit et signe ce qui lui a été demandé. Signer et consulter ce qui a déjà été recueilli ne dépend pas du module. Il s’agit d’une signature électronique simple.',
    ]],
  },
  '2026.12.19': {
    title: 'Dates informatiques et statuts des mesures',
    items: [[
      'Informatique : les indicateurs de changements, d’incidents et de problèmes ouverts n’affichent plus toujours zéro',
      'Informatique : il est possible d’enregistrer un changement à risque critique',
      'Informatique : enregistrer de nouveau un changement, un incident ou un problème ne modifie plus les dates d’approbation, de mise en œuvre, de résolution et de clôture',
      'Mesures unifiées : une mesure « Vérifié » compte désormais comme mise en œuvre dans les pourcentages et dans la couverture par norme',
      'Mesures unifiées : le statut « Écart » dispose désormais d’un libellé et d’un filtre, et le formulaire indique les normes associées jusqu’à la clause',
      'Données de démonstration : la Déclaration d’applicabilité utilise les codes du catalogue (A.5.1…) et ne peut plus dupliquer de mesures',
    ]],
  },
  '2026.12.18': {
    title: 'Motif de la demande dans la vérification d’identité',
    items: [[
      'Lorsque l’information sur les données personnelles est active, la personne qui demande une vérification choisit le motif (loi, contrat, norme ou intérêt légitime) et la personne vérifiée reçoit la notice déjà remplie avec le nom de l’organisation, la base juridique et les durées de conservation.',
      'La personne dont le nom est seulement consulté dans les listes de sanctions a également sa notice, prête à copier et à envoyer.',
    ]],
  },
  '2026.12.17': {
    title: 'Recharger une page conserve la session',
    items: [['Recharger une page alors que la session est ouverte ne renvoie plus à l’écran de connexion']],
  },
  '2026.12.16': {
    title: 'Ajustements des listes, statuts et champs facultatifs',
    items: [[
      'Politiques : en modification, le bouton indique désormais « Enregistrer », et les dates de révision et d’entrée en vigueur peuvent être effacées',
      'Mesures unifiées : le filtre ISO 27001 affiche de nouveau les mesures',
      'Gouvernance : la bibliothèque de mesures et les obligations réglementaires affichent le bon statut de chaque enregistrement et permettent de choisir tous les statuts',
      'Dans les contrôles ISO 9001, les changements et les incidents informatiques, effacer un champ facultatif le vide désormais, et zéro utilisateur concerné est bien enregistré',
      'Données de démonstration : les mesures de la Déclaration d’applicabilité réapparaissent dans les listes par thème',
    ]],
  },
  '2026.12.15': {
    title: 'Corrections dans les formulaires et les listes',
    items: [[
      'Politiques : toutes les catégories proposées peuvent être enregistrées',
      'Authentification unique (SSO) : le formulaire affiche la configuration enregistrée et un nouvel enregistrement ne l’efface plus',
      'Audits : il est possible d’enregistrer un constat sans échéance, et les constats majeurs et critiques créent l’action corrective automatique',
      'SOC 2 : les critères marqués comme conformes comptent désormais dans le score',
      'Mesures unifiées et obligations réglementaires : la création d’un enregistrement et l’attribution d’une mesure manquante fonctionnent de nouveau',
      'Évolutions réglementaires : les listes des évolutions et du calendrier réapparaissent',
      'Sont désormais enregistrés : le responsable et le niveau résiduel attendu du traitement des risques, les notes de la CAPA qualité, la médiane et l’écart femmes-hommes des bandes salariales et la catégorie des problèmes informatiques',
      'Dans AML, SoA, NIS2, la CAPA qualité et les problèmes informatiques, effacer un champ facultatif le vide désormais',
    ]],
  },
  '2026.12.14': {
    title: 'Clés d’API et webhooks',
    items: [
      [
        'Avec le module API Access : clés d’API de l’organisation avec autorisations, validité, limite de requêtes, révocation et journal d’utilisation',
        'Avec le module API Access : d’autres systèmes peuvent lire les risques, tâches, projets, preuves et incidents, et créer des risques, des tâches et des incidents',
        'Avec le module API Access : les webhooks sont désormais envoyés au moment des événements, signés et avec de nouvelles tentatives',
        'Nouveaux événements d’incidents et exemples dans la documentation de l’API',
      ],
      ['La page des webhooks affiche le motif des livraisons en échec et permet de copier le secret'],
    ],
  },
  '2026.12.13': {
    title: 'Validation des données et messages d’erreur',
    items: [
      ['Renforcement de la validation des données saisies dans toute l’application'],
      [
        'Lorsqu’une modification est refusée, l’application affiche désormais le motif',
        'Un texte trop long est refusé avec un avertissement, au lieu d’être tronqué',
        'Une adresse saisie sans "https://" est complétée automatiquement dans les champs de lien',
      ],
    ],
  },
  '2026.12.12': {
    title: 'Information de la personne qui vérifie son identité',
    items: [[
      'Nous avons préparé l’information sur les données personnelles destinée à la personne qui va vérifier son identité : dans l’e-mail contenant le lien, sur une page dédiée en portugais et en anglais et dans un texte à copier. Elle sera activée après la relecture juridique',
    ]],
  },
  '2026.12.11': {
    title: 'Inventaire d’IA complet',
    items: [
      [
        'Avec le module AI Inventory : fiche complète de chaque système, avec modification et retrait de l’inventaire sans effacer l’historique',
        'Avec le module AI Inventory : questions guidées du règlement sur l’IA, avec proposition de niveau de risque et justification de la décision',
        'Avec le module AI Inventory : lien de chaque système avec l’ISO/IEC 42001 et avec les analyses d’impact',
        'Avec le module AI Inventory : export de l’inventaire au format Excel et en document à imprimer ou à enregistrer en PDF',
      ],
      [
        'Les boutons « Nouvelle évaluation » et « Nouveau risque » de la Gouvernance IA fonctionnent désormais',
        'L’inventaire n’affiche plus seulement les 20 systèmes les plus récents',
      ],
      ['Renforcement de la validation des enregistrements de gouvernance de l’IA'],
    ],
  },
  '2026.12.10': {
    title: 'Analyses d’impact (AIPD) guidées',
    items: [
      [
        'Avec le module DPIA Wizard : questionnaire pour déterminer si l’analyse est obligatoire (article 35 du RGPD, liste de la CNPD portugaise et critères européens)',
        'Avec le module DPIA Wizard : matrice des risques, avant et après les mesures, avec proposition de résultat',
        'Avec le module DPIA Wizard : lien avec l’activité de traitement, avis des personnes concernées et avis du délégué à la protection des données',
        'Avec le module DPIA Wizard : document complet de l’analyse à imprimer ou à enregistrer en PDF et à signer',
      ],
      [
        'La modification du statut d’une AIPD n’échoue plus : les statuts sont Brouillon, En révision et Terminée',
        'Le passage d’une violation de données au statut de notification, désormais « En notification », n’échoue plus',
      ],
      ['Renforcement de la validation des enregistrements relatifs à la vie privée'],
    ],
  },
  '2026.12.9': {
    title: 'Les demandes des personnes concernées de bout en bout',
    items: [
      [
        'Dans RGPD, onglet DSAR, vous disposez de l’adresse du formulaire public à copier dans votre politique de confidentialité',
        'Avec le module DSAR Workflows : un responsable par demande, avec des alertes 7 et 3 jours avant l’échéance et lorsqu’elle est dépassée',
        'Avec le module DSAR Workflows : enregistrement de la manière dont l’identité du demandeur a été confirmée',
        'Avec le module DSAR Workflows : prolongation du délai avec justification, en informant la personne concernée',
        'Avec le module DSAR Workflows : réponse à la personne concernée avec pièces jointes, envoyée par e-mail ou enregistrée lorsqu’elle part par un autre moyen, avec justificatif et historique',
        'Avec le module DSAR Workflows : dossier de chaque demande à imprimer ou à enregistrer en PDF, pour les audits',
      ],
      ['Renforcement de la validation des demandes des personnes concernées, y compris celles reçues par le formulaire public'],
    ],
  },
  '2026.12.8': {
    title: 'Évaluation complète des fournisseurs',
    items: [
      [
        'Dans Fournisseurs, vous voyez toutes les réponses de chaque questionnaire, avec les points d’attention, et vous pouvez les imprimer',
        'Avec le module Vendor Security : vos propres modèles de questionnaire, avec vos questions et pondérations',
        'Avec le module Vendor Security : réévaluation périodique de chaque fournisseur, avec une alerte aux administrateurs 14 jours avant et à la date',
        'Avec le module Vendor Security : le fournisseur joint certificats, politiques et rapports comme preuve',
      ],
      [
        'Le score tient compte du sens de chaque réponse (un « Oui » à « avez-vous subi des incidents ? » ne compte plus en faveur) et ce qui reste sans réponse ne compte pas en faveur. Pour les anciens questionnaires, le score enregistré ne change que si vous choisissez d’appliquer le nouveau',
        'Le formulaire du fournisseur affiche désormais la dernière section, Conformité et audit',
      ],
      ['Renforcement de la validation des données des fournisseurs et des questionnaires'],
    ],
  },
  '2026.12.7': {
    title: 'Paiement de l’abonnement',
    items: [
      [
        'Lorsque le paiement en ligne est le mode convenu, vous payez l’abonnement dans Facturation, par carte ou prélèvement, avec renouvellement automatique',
        'Si un renouvellement échoue, l’application vous avertit : tout est maintenu pendant 14 jours, puis l’accès passe en lecture seule et il est suspendu au bout de 30 jours ; les données sont conservées',
      ],
      ['Le changement de formule est désormais traité avec nous, afin que la proposition et les conditions soient convenues avant tout prélèvement'],
      ['Validation renforcée des notifications reçues de services externes'],
    ],
  },
  '2026.12.6': {
    title: 'Abonnement et factures plus clairs',
    items: [[
      'Dans Facturation, vous voyez l’abonnement ligne par ligne (formule, modules supplémentaires et modules complémentaires), la TVA et la date de la prochaine facture',
      'La facture comporte désormais le prix de la formule et une ligne par supplément',
    ]],
  },
  '2026.12.5': {
    title: 'Changement de pack sans interruption',
    items: [[
      'Le pack de vérification d’identité est celui convenu avec vous ; une modification de la mensualité ou des prix ne s’applique qu’à partir de la mensualité suivante (ou de la prochaine annuité)',
      'Tant qu’une nouvelle proposition attend son acceptation, ou n’a pas encore commencé, la vérification automatique continue aux conditions en vigueur',
    ]],
  },
  '2026.12.4': {
    title: 'Avis juridiques et DPA sur la plateforme',
    items: [[
      'L’administrateur lit et accepte l’accord de traitement des données sur la plateforme elle-même',
      'Les modifications du DPA, des sous-traitants ultérieurs et de la confidentialité sont annoncées ici et par e-mail, avec 30 jours de préavis et la possibilité de s’y opposer',
    ]],
  },
  '2026.12.3': {
    title: 'Tarifs de la vérification d’identité',
    items: [
      [
        'Vérification d’identité automatique avec une mensualité de 15 € incluant 15 € de consommation ; hors de ce pack, un prix propre s’applique à chaque vérification',
        'La grille tarifaire et ce qui est inclus apparaissent sur l’écran de vérification d’identité, avec le montant du mois à ce jour',
      ],
      ['Le catalogue des modules complémentaires affiche toujours tous les modules, et les montants en euros n’apparaissent plus vides ou sous la forme "NaN"'],
      ['Renforcement des autorisations pour la liaison entre organisations et la signature des rapports'],
    ],
  },
  '2026.12.2': {
    title: 'Liste ISO/IEC 42001 corrigée',
    items: [
      [
        'La liste ISO/IEC 42001 suit désormais les codes de la norme, avec les 38 mesures de l’annexe A ; ce que vous aviez déjà rempli est conservé et les anciens éléments restent consultables',
        'Veuillez confirmer les mesures signalées comme reprises de la liste précédente',
      ],
      ['Renforcement des autorisations dans la Gouvernance IA'],
    ],
  },
  '2026.12.1': {
    title: 'AI Copilot moins cher avec votre clé d’IA',
    items: [
      [
        'AI Copilot : 99 €/mois ; avec la clé d’IA de votre organisation, il passe à 49 €/mois (montants hors TVA)',
        'L’IA de la plateforme utilise désormais OpenAI par défaut',
      ],
      ['Sauvegarde avant chaque mise à jour de la plateforme', 'Mise à jour des composants et correction de failles de sécurité'],
    ],
  },
  '2026.12': {
    title: 'Navigation plus simple, assistant latéral et votre propre IA',
    items: [
      [
        'Menu en deux colonnes, avec un espace pour chaque gouvernance (facultatif : vous pouvez revenir au menu classique)',
        'Assistant à côté de n’importe quelle page, avec suggestions et raccourcis (Ctrl+J) ; vous pouvez l’élargir pour les longues conversations',
        'L’assistant sait indiquer la version utilisée et les nouveautés',
        'Utilisez votre propre clé d’IA (Anthropic ou OpenAI) : la consommation est facturée sur votre compte',
        'Vérification d’identité automatique avec Didit pour les personnes, les entreprises et les listes de sanctions',
      ],
      ['Vérification d’identité des personnes : le pays du document est désormais accepté par le fournisseur'],
      ['Mise à jour des composants et correction de failles de sécurité'],
    ],
  },
  '2026.11': {
    title: 'Vérification d’identité complète',
    items: [
      [
        'Actualisation du statut des vérifications, à la demande et automatique',
        'Envoi du lien de vérification par e-mail à la personne',
        'Plafond mensuel de consommation et rapport pour la facturation',
      ],
      ['Renforcement de la sécurité sur toute la plateforme'],
    ],
  },
  '2026.10': {
    title: 'Sept nouvelles normes, ISO 14001, gestion documentaire et recherche globale',
    items: [
      [
        'Sept normes avec liste de contrôle, preuve par exigence et score : ISO 22000, ISO 13485, ISO 20000-1, ISO 27018, ISO 27036, NIST AI RMF et ISO 23894',
        'Management environnemental ISO 14001, avec des objectifs reliés aux indicateurs ESG',
        'Gestion documentaire par norme, avec versions, approbation et documents partagés entre normes',
        'Recherche globale dans tout le contenu (Ctrl+K)',
        'Pièces jointes aux politiques, avec historique des versions',
        'Vérification d’identité indépendante du fournisseur, avec un mode manuel dès le premier jour',
        'Alertes par e-mail pour les demandes d’assistance',
      ],
      ['Listes des pages Anti-Bribery et TISAX', 'Initialisation des indicateurs CSRD/GRI'],
      ['Renforcement de la sécurité et mise à jour des composants'],
    ],
  },
  '1.0': {
    title: 'Lancement',
    items: [[
      'Tableau de bord de direction, risques, projets, tâches et preuves',
      'Rapports PDF et Excel et centre de confiance public',
      'Modules RGPD, NIS2, ISO 27701, DORA, ESG, fournisseurs et continuité d’activité',
      'Approbations, matrice RACI, formulaires de saisie, automatisations et portail des auditeurs',
      'Assistant IA',
    ]],
  },
};
